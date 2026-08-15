"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { createSession, destroySession, hashPassword, verifyPassword } from "@/lib/auth";
import { loginSchema, registerSchema } from "@/lib/validation";
import { actionError, parseForm, type ActionState } from "./shared";

/** Where a user lands after signing in, based on what they can do. */
function homeFor(role: string): string {
  if (role === "ADMIN") return "/admin";
  if (role === "AGENT") return "/schedule";
  return "/appointments";
}

/** Only allow redirects back into this app, never to an absolute URL. */
function safeNext(next: string | undefined, fallback: string): string {
  if (!next) return fallback;
  return next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

export async function loginAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = parseForm(loginSchema, formData);
  if (!parsed.ok) return parsed.state;

  const { email, password, next } = parsed.data;

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true, role: true, isActive: true },
  });

  // Compare against a dummy hash when the user is missing so that a wrong email
  // and a wrong password take the same amount of time to reject.
  const hash = user?.passwordHash ?? "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidiu";
  const passwordMatches = await verifyPassword(password, hash);

  if (!user || !passwordMatches) {
    return actionError("That email and password combination is not recognised.");
  }

  if (!user.isActive) {
    return actionError("This account has been deactivated. Contact your administrator.");
  }

  await createSession(user.id);

  // `redirect` throws internally, so it must sit outside any try/catch.
  redirect(safeNext(next, homeFor(user.role)));
}

export async function registerAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = parseForm(registerSchema, formData);
  if (!parsed.ok) return parsed.state;

  const { fullName, email, phone, password } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    return actionError("An account with that email already exists.", {
      email: "This email is already registered.",
    });
  }

  const user = await prisma.user.create({
    data: {
      fullName,
      email,
      phone,
      role: "CUSTOMER",
      passwordHash: await hashPassword(password),
      customerProfile: { create: {} },
    },
    select: { id: true },
  });

  await createSession(user.id);
  redirect("/appointments?welcome=1");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}
