"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser, type SessionUser } from "@/lib/auth";
import {
  APPLICATION_STATUS_LABELS,
  STAFF_ONLY_APPLICATION_STATUSES,
  canTransitionApplication,
  type ApplicationStatus,
} from "@/lib/enums";
import { encodeApplicationDetails } from "@/lib/application-details";
import { applicationReference, uniqueReference } from "@/lib/reference";
import {
  createApplicationSchema,
  transitionApplicationSchema,
  updateApplicationSchema,
} from "@/lib/validation";
import { actionError, actionSuccess, parseForm, type ActionState } from "./shared";

function revalidateApplicationViews(applicationId?: string): void {
  revalidatePath("/applications");
  revalidatePath("/admin");
  revalidatePath("/");
  if (applicationId) revalidatePath(`/applications/${applicationId}`);
}

/** The agent profile that should own a new application. */
async function resolveOwningAgent(
  user: SessionUser,
  requestedAgentId: string | undefined,
): Promise<{ ok: true; agentId: string } | { ok: false; error: string }> {
  if (user.role === "AGENT") {
    if (!user.agentProfileId) return { ok: false, error: "Your agent profile is missing." };
    // An agent always owns what they file, whatever the form said.
    return { ok: true, agentId: user.agentProfileId };
  }

  if (!requestedAgentId) return { ok: false, error: "Choose the agent handling this application." };

  const agent = await prisma.agentProfile.findUnique({
    where: { id: requestedAgentId },
    select: { id: true },
  });

  if (!agent) return { ok: false, error: "That agent could not be found." };
  return { ok: true, agentId: agent.id };
}

export async function createApplicationAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  if (user.role === "CUSTOMER") {
    return actionError("Applications are filed by your agent. Book a consultation to get started.");
  }

  const parsed = parseForm(createApplicationSchema, formData);
  if (!parsed.ok) return parsed.state;

  const data = parsed.data;

  const owner = await resolveOwningAgent(user, data.agentId);
  if (!owner.ok) return actionError(owner.error);

  const [customer, product] = await Promise.all([
    prisma.user.findUnique({ where: { id: data.customerId }, select: { id: true, role: true } }),
    prisma.product.findUnique({
      where: { id: data.productId },
      select: { id: true, isActive: true, minCoverageAmount: true, maxCoverageAmount: true },
    }),
  ]);

  if (!customer || customer.role !== "CUSTOMER") return actionError("That client could not be found.");
  if (!product) return actionError("That product could not be found.");
  if (!product.isActive) return actionError("That product is no longer offered.");

  const coverageError = validateCoverage(data.coverageAmount, product);
  if (coverageError) return actionError(coverageError, { coverageAmount: coverageError });

  // Linking to a consultation is optional, but if given it must belong to this
  // client and not already carry an application.
  if (data.appointmentId) {
    const appointment = await prisma.appointment.findUnique({
      where: { id: data.appointmentId },
      select: { customerId: true, application: { select: { id: true } } },
    });

    if (!appointment || appointment.customerId !== data.customerId) {
      return actionError("That consultation does not belong to this client.");
    }
    if (appointment.application) {
      return actionError("That consultation already has an application.");
    }
  }

  const reference = await uniqueReference(applicationReference, async (candidate) => {
    const hit = await prisma.application.findUnique({
      where: { reference: candidate },
      select: { id: true },
    });
    return hit !== null;
  });

  const application = await prisma.application.create({
    data: {
      reference,
      agentId: owner.agentId,
      customerId: data.customerId,
      productId: data.productId,
      appointmentId: data.appointmentId || null,
      status: "DRAFT",
      coverageAmount: data.coverageAmount,
      premiumAmount: data.premiumAmount,
      frequency: data.frequency,
      effectiveDate: data.effectiveDate ? new Date(`${data.effectiveDate}T00:00:00Z`) : null,
      detailsJson: encodeApplicationDetails({ beneficiaries: data.beneficiaries, notes: data.notes }),
      events: {
        create: { toStatus: "DRAFT", note: "Application created.", actorId: user.id },
      },
    },
    select: { id: true, reference: true },
  });

  revalidateApplicationViews(application.id);
  return actionSuccess(`Application ${application.reference} created.`);
}

function validateCoverage(
  amount: number,
  product: { minCoverageAmount: number; maxCoverageAmount: number },
): string | null {
  if (product.minCoverageAmount > 0 && amount < product.minCoverageAmount) {
    return `Coverage is below this product's minimum.`;
  }
  if (product.maxCoverageAmount > 0 && amount > product.maxCoverageAmount) {
    return `Coverage is above this product's maximum.`;
  }
  return null;
}

async function loadApplicationFor(
  applicationId: string,
  user: SessionUser,
): Promise<
  | {
      ok: true;
      application: {
        id: string;
        reference: string;
        status: string;
        customerId: string;
        detailsJson: string;
        product: { minCoverageAmount: number; maxCoverageAmount: number };
      };
      isStaff: boolean;
    }
  | { ok: false; error: string }
> {
  const application = await prisma.application.findUnique({
    where: { id: applicationId },
    select: {
      id: true,
      reference: true,
      status: true,
      customerId: true,
      detailsJson: true,
      agent: { select: { userId: true } },
      product: { select: { minCoverageAmount: true, maxCoverageAmount: true } },
    },
  });

  if (!application) return { ok: false, error: "That application could not be found." };

  const isAdmin = user.role === "ADMIN";
  const isOwningAgent = user.role === "AGENT" && application.agent.userId === user.id;
  const isCustomer = application.customerId === user.id;

  if (!isAdmin && !isOwningAgent && !isCustomer) {
    return { ok: false, error: "You do not have access to that application." };
  }

  return { ok: true, application, isStaff: isAdmin || isOwningAgent };
}

export async function updateApplicationAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const parsed = parseForm(updateApplicationSchema, formData);
  if (!parsed.ok) return parsed.state;

  const loaded = await loadApplicationFor(parsed.data.applicationId, user);
  if (!loaded.ok) return actionError(loaded.error);
  if (!loaded.isStaff) return actionError("Only your agent can edit an application's figures.");

  const status = loaded.application.status as ApplicationStatus;
  if (status !== "DRAFT" && status !== "SUBMITTED") {
    return actionError(
      `An application that is ${APPLICATION_STATUS_LABELS[status].toLowerCase()} can no longer be edited.`,
    );
  }

  const coverageError = validateCoverage(parsed.data.coverageAmount, loaded.application.product);
  if (coverageError) return actionError(coverageError, { coverageAmount: coverageError });

  await prisma.application.update({
    where: { id: loaded.application.id },
    data: {
      coverageAmount: parsed.data.coverageAmount,
      premiumAmount: parsed.data.premiumAmount,
      frequency: parsed.data.frequency,
      effectiveDate: parsed.data.effectiveDate
        ? new Date(`${parsed.data.effectiveDate}T00:00:00Z`)
        : null,
      detailsJson: encodeApplicationDetails({
        beneficiaries: parsed.data.beneficiaries,
        notes: parsed.data.notes,
      }),
    },
  });

  revalidateApplicationViews(loaded.application.id);
  return actionSuccess("Application updated.");
}

export async function transitionApplicationAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const parsed = parseForm(transitionApplicationSchema, formData);
  if (!parsed.ok) return parsed.state;

  const loaded = await loadApplicationFor(parsed.data.applicationId, user);
  if (!loaded.ok) return actionError(loaded.error);

  const from = loaded.application.status as ApplicationStatus;
  const to = parsed.data.status;

  if (from === to) return actionSuccess("No change needed.");

  if (!canTransitionApplication(from, to)) {
    return actionError(
      `An application that is ${APPLICATION_STATUS_LABELS[from].toLowerCase()} cannot become ${APPLICATION_STATUS_LABELS[to].toLowerCase()}.`,
    );
  }

  // An underwriting decision is never the client's to make. Withdrawing is.
  if (!loaded.isStaff && STAFF_ONLY_APPLICATION_STATUSES.includes(to)) {
    return actionError("Only your agent can move an application to that stage.");
  }

  const now = new Date();
  const isDecision = to === "APPROVED" || to === "DECLINED";

  await prisma.$transaction([
    prisma.application.update({
      where: { id: loaded.application.id },
      data: {
        status: to,
        submittedAt: to === "SUBMITTED" ? now : undefined,
        decidedAt: isDecision ? now : undefined,
        decisionNotes: isDecision ? parsed.data.note ?? null : undefined,
      },
    }),
    prisma.applicationEvent.create({
      data: {
        applicationId: loaded.application.id,
        fromStatus: from,
        toStatus: to,
        note: parsed.data.note,
        actorId: user.id,
      },
    }),
  ]);

  revalidateApplicationViews(loaded.application.id);
  return actionSuccess(
    `Application ${loaded.application.reference} is now ${APPLICATION_STATUS_LABELS[to].toLowerCase()}.`,
  );
}
