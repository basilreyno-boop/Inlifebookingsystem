"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { hashPassword, requireRole } from "@/lib/auth";
import { createStaffUserSchema, productSchema, toggleUserSchema } from "@/lib/validation";
import { actionError, actionSuccess, parseForm, type ActionState } from "./shared";

function revalidateAdminViews(): void {
  revalidatePath("/admin");
  revalidatePath("/admin/products");
  revalidatePath("/admin/users");
  revalidatePath("/book");
}

export async function saveProductAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireRole("ADMIN");

  const parsed = parseForm(productSchema, formData);
  if (!parsed.ok) return parsed.state;

  const { productId, code, minCoverageAmount, maxCoverageAmount, ...fields } = parsed.data;

  if (maxCoverageAmount > 0 && maxCoverageAmount < minCoverageAmount) {
    return actionError("Maximum coverage must be at least the minimum.", {
      maxCoverageAmount: "This must be at least the minimum.",
    });
  }

  // `code` is unique, so check it against every product except this one.
  const clash = await prisma.product.findFirst({
    where: { code, ...(productId ? { id: { not: productId } } : {}) },
    select: { id: true },
  });

  if (clash) {
    return actionError("Another product already uses that code.", {
      code: "This code is already taken.",
    });
  }

  const data = { code, minCoverageAmount, maxCoverageAmount, ...fields };

  if (productId) {
    await prisma.product.update({ where: { id: productId }, data });
    revalidateAdminViews();
    return actionSuccess(`${data.name} updated.`);
  }

  await prisma.product.create({ data });
  revalidateAdminViews();
  return actionSuccess(`${data.name} added.`);
}

export async function toggleProductAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireRole("ADMIN");

  const productId = formData.get("productId");
  if (typeof productId !== "string" || !productId) {
    return actionError("That product could not be found.");
  }

  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true, name: true, isActive: true },
  });

  if (!product) return actionError("That product could not be found.");

  await prisma.product.update({
    where: { id: product.id },
    data: { isActive: !product.isActive },
  });

  revalidateAdminViews();
  return actionSuccess(
    `${product.name} is now ${product.isActive ? "retired" : "available"}.`,
  );
}

export async function createStaffUserAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireRole("ADMIN");

  const parsed = parseForm(createStaffUserSchema, formData);
  if (!parsed.ok) return parsed.state;

  const { fullName, email, phone, password, role, licenseNumber, timezone } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    return actionError("A user with that email already exists.", {
      email: "This email is already registered.",
    });
  }

  if (role === "AGENT" && !licenseNumber) {
    return actionError("An agent needs a license number.", {
      licenseNumber: "Required for agents.",
    });
  }

  if (role === "AGENT" && licenseNumber) {
    const licenseClash = await prisma.agentProfile.findUnique({
      where: { licenseNumber },
      select: { id: true },
    });
    if (licenseClash) {
      return actionError("That license number is already registered.", {
        licenseNumber: "This license number is already in use.",
      });
    }
  }

  await prisma.user.create({
    data: {
      fullName,
      email,
      phone,
      role,
      passwordHash: await hashPassword(password),
      ...(role === "AGENT" && licenseNumber
        ? {
            agentProfile: {
              create: {
                licenseNumber,
                timezone: timezone || process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE || "Asia/Manila",
              },
            },
          }
        : {}),
      ...(role === "CUSTOMER" ? { customerProfile: { create: {} } } : {}),
    },
  });

  revalidateAdminViews();
  return actionSuccess(`${fullName} added as ${role.toLowerCase()}.`);
}

export async function setUserActiveAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const admin = await requireRole("ADMIN");

  const parsed = parseForm(toggleUserSchema, formData);
  if (!parsed.ok) return parsed.state;

  if (parsed.data.userId === admin.id) {
    return actionError("You cannot deactivate your own account.");
  }

  const user = await prisma.user.findUnique({
    where: { id: parsed.data.userId },
    select: { id: true, fullName: true },
  });

  if (!user) return actionError("That user could not be found.");

  await prisma.user.update({
    where: { id: user.id },
    data: { isActive: parsed.data.isActive },
  });

  revalidateAdminViews();
  return actionSuccess(
    `${user.fullName} ${parsed.data.isActive ? "reactivated" : "deactivated"}.`,
  );
}

/** Assign the products an agent is licensed to sell. */
export async function setAgentProductsAdminAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireRole("ADMIN");

  const agentId = formData.get("agentId");
  if (typeof agentId !== "string" || !agentId) return actionError("Choose an agent.");

  const productIds = formData
    .getAll("productIds")
    .filter((value): value is string => typeof value === "string");

  const agent = await prisma.agentProfile.findUnique({
    where: { id: agentId },
    select: { id: true, user: { select: { fullName: true } } },
  });

  if (!agent) return actionError("That agent could not be found.");

  const valid = await prisma.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true },
  });

  await prisma.$transaction([
    prisma.agentProduct.deleteMany({ where: { agentId: agent.id } }),
    prisma.agentProduct.createMany({
      data: valid.map((product) => ({ agentId: agent.id, productId: product.id })),
    }),
  ]);

  revalidateAdminViews();
  return actionSuccess(
    `${agent.user.fullName} now offers ${valid.length} product${valid.length === 1 ? "" : "s"}.`,
  );
}
