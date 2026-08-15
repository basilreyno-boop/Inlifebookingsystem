import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "./db";
import type { UserRole } from "./enums";

const COOKIE_NAME = "inlife_session";
const SESSION_DAYS = 7;
const BCRYPT_ROUNDS = 10;

function sessionSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;

  if (!secret || secret.length < 32) {
    // Failing loudly beats silently signing sessions with a guessable key.
    throw new Error(
      "SESSION_SECRET must be set to at least 32 characters. Copy .env.example to .env and generate one with: openssl rand -base64 32",
    );
  }

  return new TextEncoder().encode(secret);
}

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  /** Present only for users with the AGENT role. */
  agentProfileId?: string;
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** Issue a signed session cookie for a user id. */
export async function createSession(userId: string): Promise<void> {
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expires)
    .sign(sessionSecret());

  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

/**
 * The signed-in user, or null.
 *
 * The cookie only carries a user id; role and status are read from the database
 * on every request so that deactivating a user or changing their role takes
 * effect immediately rather than when their token happens to expire.
 */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;

  let userId: string;
  try {
    const { payload } = await jwtVerify(token, sessionSecret());
    if (typeof payload.sub !== "string") return null;
    userId = payload.sub;
  } catch {
    // Expired, tampered with, or signed by a rotated secret.
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      agentProfile: { select: { id: true } },
    },
  });

  if (!user || !user.isActive) return null;

  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role as UserRole,
    agentProfileId: user.agentProfile?.id,
  };
}

/** The signed-in user, or a redirect to the login page. */
export async function requireUser(returnTo?: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (user) return user;

  redirect(returnTo ? `/login?next=${encodeURIComponent(returnTo)}` : "/login");
}

/** The signed-in user, provided they hold one of the given roles. */
export async function requireRole(...roles: UserRole[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/?error=forbidden");
  return user;
}

/** The agent profile id of the signed-in agent. */
export async function requireAgentProfile(): Promise<SessionUser & { agentProfileId: string }> {
  const user = await requireRole("AGENT");
  if (!user.agentProfileId) redirect("/?error=missing-agent-profile");
  return user as SessionUser & { agentProfileId: string };
}

/**
 * May `user` read or act on records belonging to `ownerUserId`?
 * Admins see everything; everyone else sees only their own.
 */
export function ownsOrAdmin(user: SessionUser, ownerUserId: string): boolean {
  return user.role === "ADMIN" || user.id === ownerUserId;
}
