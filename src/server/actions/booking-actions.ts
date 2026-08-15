"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getCurrentUser, requireUser, type SessionUser } from "@/lib/auth";
import { canTransitionAppointment, type AppointmentStatus } from "@/lib/enums";
import { appointmentReference, uniqueReference } from "@/lib/reference";
import {
  agentNotesSchema,
  appointmentStatusSchema,
  cancelAppointmentSchema,
  createBookingSchema,
  rescheduleSchema,
  slotQuerySchema,
} from "@/lib/validation";
import { getAvailableSlots, verifyBookable, type AvailabilityResult } from "../scheduling-service";
import { actionError, actionSuccess, parseForm, type ActionState } from "./shared";

/** Pages that show appointment data and must refresh after a write. */
function revalidateAppointmentViews(): void {
  revalidatePath("/appointments");
  revalidatePath("/schedule");
  revalidatePath("/admin");
  revalidatePath("/");
}

/**
 * Slots for the booking picker.
 *
 * Called from a client component, so it validates its own arguments rather than
 * trusting the caller.
 */
export async function fetchSlotsAction(input: {
  agentId: string;
  productId?: string;
  from?: string;
  days?: number;
  excludeAppointmentId?: string;
}): Promise<{ ok: true; data: AvailabilityResult } | { ok: false; error: string }> {
  await requireUser();

  const parsed = slotQuerySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That availability request was not valid." };

  const result = await getAvailableSlots({
    agentId: parsed.data.agentId,
    productId: parsed.data.productId || null,
    from: parsed.data.from,
    days: parsed.data.days,
    excludeAppointmentId: input.excludeAppointmentId,
  });

  if (!result) return { ok: false, error: "That agent could not be found." };
  return { ok: true, data: result };
}

/**
 * Decide whose appointment this is.
 *
 * A client may only ever book for themselves. Staff may book on behalf of a
 * client, and an agent may only book onto their own calendar.
 */
async function resolveBookingParties(
  user: SessionUser,
  agentId: string,
  customerId: string | undefined,
): Promise<{ ok: true; agentId: string; customerId: string } | { ok: false; error: string }> {
  if (user.role === "CUSTOMER") {
    return { ok: true, agentId, customerId: user.id };
  }

  if (!customerId) {
    return { ok: false, error: "Choose which client this booking is for." };
  }

  const customer = await prisma.user.findUnique({
    where: { id: customerId },
    select: { id: true, role: true, isActive: true },
  });

  if (!customer || customer.role !== "CUSTOMER" || !customer.isActive) {
    return { ok: false, error: "That client could not be found." };
  }

  if (user.role === "AGENT" && agentId !== user.agentProfileId) {
    return { ok: false, error: "You can only create bookings on your own calendar." };
  }

  return { ok: true, agentId, customerId: customer.id };
}

export async function createBookingAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const parsed = parseForm(createBookingSchema, formData);
  if (!parsed.ok) return parsed.state;

  const { agentId, productId, startAt, mode, customerNotes, customerId } = parsed.data;

  const parties = await resolveBookingParties(user, agentId, customerId);
  if (!parties.ok) return actionError(parties.error);

  const isStaff = user.role !== "CUSTOMER";

  try {
    const reference = await prisma.$transaction(async (tx) => {
      // Re-checked inside the transaction: the slot list the browser is holding
      // may already be stale by the time this runs.
      const check = await verifyBookable({
        agentId: parties.agentId,
        productId,
        startAt,
        allowOutsideWorkingHours: isStaff,
        db: tx,
      });

      if (!check.ok) throw new BookingError(check.error ?? "That time is no longer available.");

      const code = await uniqueReference(appointmentReference, async (candidate) => {
        const hit = await tx.appointment.findUnique({
          where: { reference: candidate },
          select: { id: true },
        });
        return hit !== null;
      });

      await tx.appointment.create({
        data: {
          reference: code,
          agentId: parties.agentId,
          customerId: parties.customerId,
          productId,
          startAt,
          endAt: check.endAt,
          mode,
          // A client's request awaits the agent; staff booking it is already agreed.
          status: isStaff ? "CONFIRMED" : "PENDING",
          customerNotes,
          createdById: user.id,
        },
      });

      return code;
    });

    revalidateAppointmentViews();
    return actionSuccess(`Booking ${reference} created.`);
  } catch (error) {
    if (error instanceof BookingError) return actionError(error.message);
    throw error;
  }
}

/** Thrown inside a transaction to roll it back with a message for the user. */
class BookingError extends Error {}

/** Load an appointment and confirm the current user may act on it. */
async function loadAppointmentFor(
  appointmentId: string,
  user: SessionUser,
): Promise<
  | {
      ok: true;
      appointment: {
        id: string;
        reference: string;
        status: string;
        agentId: string;
        customerId: string;
        productId: string | null;
        startAt: Date;
      };
      isStaff: boolean;
    }
  | { ok: false; error: string }
> {
  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true,
      reference: true,
      status: true,
      agentId: true,
      customerId: true,
      productId: true,
      startAt: true,
      agent: { select: { userId: true } },
    },
  });

  if (!appointment) return { ok: false, error: "That booking could not be found." };

  const isAdmin = user.role === "ADMIN";
  const isOwningAgent = user.role === "AGENT" && appointment.agent.userId === user.id;
  const isCustomer = appointment.customerId === user.id;

  if (!isAdmin && !isOwningAgent && !isCustomer) {
    return { ok: false, error: "You do not have access to that booking." };
  }

  return { ok: true, appointment, isStaff: isAdmin || isOwningAgent };
}

export async function cancelAppointmentAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const parsed = parseForm(cancelAppointmentSchema, formData);
  if (!parsed.ok) return parsed.state;

  const loaded = await loadAppointmentFor(parsed.data.appointmentId, user);
  if (!loaded.ok) return actionError(loaded.error);

  const status = loaded.appointment.status as AppointmentStatus;
  if (!canTransitionAppointment(status, "CANCELLED")) {
    return actionError(`A ${status.toLowerCase()} booking cannot be cancelled.`);
  }

  await prisma.appointment.update({
    where: { id: loaded.appointment.id },
    data: {
      status: "CANCELLED",
      cancelledAt: new Date(),
      cancelledReason: parsed.data.reason ?? (loaded.isStaff ? "Cancelled by staff" : "Cancelled by client"),
    },
  });

  revalidateAppointmentViews();
  revalidatePath(`/appointments/${loaded.appointment.id}`);
  return actionSuccess(`Booking ${loaded.appointment.reference} cancelled.`);
}

export async function rescheduleAppointmentAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const parsed = parseForm(rescheduleSchema, formData);
  if (!parsed.ok) return parsed.state;

  const loaded = await loadAppointmentFor(parsed.data.appointmentId, user);
  if (!loaded.ok) return actionError(loaded.error);

  const status = loaded.appointment.status as AppointmentStatus;
  if (status !== "PENDING" && status !== "CONFIRMED") {
    return actionError(`A ${status.toLowerCase()} booking cannot be moved.`);
  }

  try {
    await prisma.$transaction(async (tx) => {
      const check = await verifyBookable({
        agentId: loaded.appointment.agentId,
        productId: loaded.appointment.productId,
        startAt: parsed.data.startAt,
        // The appointment must not count itself as a conflict.
        excludeAppointmentId: loaded.appointment.id,
        allowOutsideWorkingHours: loaded.isStaff,
        db: tx,
      });

      if (!check.ok) throw new BookingError(check.error ?? "That time is not available.");

      await tx.appointment.update({
        where: { id: loaded.appointment.id },
        data: {
          startAt: parsed.data.startAt,
          endAt: check.endAt,
          rescheduledFrom: loaded.appointment.startAt.toISOString(),
          // Moving a confirmed booking as a client puts it back in the agent's queue.
          status: loaded.isStaff ? status : "PENDING",
          agentNotes: parsed.data.reason
            ? `Rescheduled: ${parsed.data.reason}`
            : undefined,
        },
      });
    });
  } catch (error) {
    if (error instanceof BookingError) return actionError(error.message);
    throw error;
  }

  revalidateAppointmentViews();
  revalidatePath(`/appointments/${loaded.appointment.id}`);
  return actionSuccess(`Booking ${loaded.appointment.reference} moved.`);
}

export async function updateAppointmentStatusAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const parsed = parseForm(appointmentStatusSchema, formData);
  if (!parsed.ok) return parsed.state;

  const loaded = await loadAppointmentFor(parsed.data.appointmentId, user);
  if (!loaded.ok) return actionError(loaded.error);

  // Confirming, completing and marking a no-show are the agent's calls, not the
  // client's. A client cancelling goes through cancelAppointmentAction.
  if (!loaded.isStaff) {
    return actionError("Only the agent or an administrator can change a booking's status.");
  }

  const from = loaded.appointment.status as AppointmentStatus;
  const to = parsed.data.status;

  if (from === to) return actionSuccess("No change needed.");
  if (!canTransitionAppointment(from, to)) {
    return actionError(`A ${from.toLowerCase()} booking cannot become ${to.toLowerCase()}.`);
  }

  await prisma.appointment.update({
    where: { id: loaded.appointment.id },
    data: {
      status: to,
      ...(to === "CANCELLED"
        ? { cancelledAt: new Date(), cancelledReason: parsed.data.note ?? "Cancelled by staff" }
        : {}),
    },
  });

  revalidateAppointmentViews();
  revalidatePath(`/appointments/${loaded.appointment.id}`);
  return actionSuccess(`Booking ${loaded.appointment.reference} marked ${to.toLowerCase()}.`);
}

export async function saveAgentNotesAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return actionError("Your session has expired. Please sign in again.");

  const parsed = parseForm(agentNotesSchema, formData);
  if (!parsed.ok) return parsed.state;

  const loaded = await loadAppointmentFor(parsed.data.appointmentId, user);
  if (!loaded.ok) return actionError(loaded.error);

  // Consultation notes are internal — a client must never be able to write them.
  if (!loaded.isStaff) return actionError("Only the agent can edit consultation notes.");

  await prisma.appointment.update({
    where: { id: loaded.appointment.id },
    data: { agentNotes: parsed.data.agentNotes ?? null },
  });

  revalidatePath(`/appointments/${loaded.appointment.id}`);
  return actionSuccess("Notes saved.");
}
