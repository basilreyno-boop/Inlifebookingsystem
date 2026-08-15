import "server-only";

import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { BLOCKING_APPOINTMENT_STATUSES } from "@/lib/enums";

/**
 * Scope filters.
 *
 * Every list query runs through one of these, so "who can see what" is decided
 * in one place instead of being re-derived on each page.
 */
export function appointmentScopeFor(user: SessionUser) {
  if (user.role === "ADMIN") return {};
  if (user.role === "AGENT") return { agent: { userId: user.id } };
  return { customerId: user.id };
}

export function applicationScopeFor(user: SessionUser) {
  if (user.role === "ADMIN") return {};
  if (user.role === "AGENT") return { agent: { userId: user.id } };
  return { customerId: user.id };
}

const APPOINTMENT_LIST_SELECT = {
  id: true,
  reference: true,
  startAt: true,
  endAt: true,
  status: true,
  mode: true,
  location: true,
  customerNotes: true,
  agent: {
    select: { id: true, timezone: true, user: { select: { fullName: true, email: true } } },
  },
  customer: { select: { id: true, fullName: true, email: true, phone: true } },
  product: { select: { id: true, name: true, category: true } },
  application: { select: { id: true, reference: true, status: true } },
} as const;

export type AppointmentListItem = Awaited<ReturnType<typeof listAppointments>>[number];

export async function listAppointments(
  user: SessionUser,
  options: { upcoming?: boolean; statuses?: string[]; take?: number } = {},
) {
  const now = new Date();

  return prisma.appointment.findMany({
    where: {
      ...appointmentScopeFor(user),
      ...(options.statuses ? { status: { in: options.statuses } } : {}),
      ...(options.upcoming === true ? { startAt: { gte: now } } : {}),
      ...(options.upcoming === false ? { startAt: { lt: now } } : {}),
    },
    select: APPOINTMENT_LIST_SELECT,
    orderBy: { startAt: options.upcoming === false ? "desc" : "asc" },
    ...(options.take ? { take: options.take } : {}),
  });
}

export async function getAppointment(id: string, user: SessionUser) {
  const appointment = await prisma.appointment.findFirst({
    where: { id, ...appointmentScopeFor(user) },
    select: {
      ...APPOINTMENT_LIST_SELECT,
      agentNotes: true,
      cancelledAt: true,
      cancelledReason: true,
      rescheduledFrom: true,
      createdAt: true,
      productId: true,
      agent: {
        select: {
          id: true,
          timezone: true,
          title: true,
          slotDurationMinutes: true,
          user: { select: { id: true, fullName: true, email: true, phone: true } },
        },
      },
    },
  });

  return appointment;
}

const APPLICATION_LIST_SELECT = {
  id: true,
  reference: true,
  status: true,
  coverageAmount: true,
  premiumAmount: true,
  frequency: true,
  effectiveDate: true,
  submittedAt: true,
  decidedAt: true,
  createdAt: true,
  agent: { select: { id: true, user: { select: { fullName: true } } } },
  customer: { select: { id: true, fullName: true, email: true } },
  product: { select: { id: true, name: true, category: true } },
} as const;

export type ApplicationListItem = Awaited<ReturnType<typeof listApplications>>[number];

export async function listApplications(
  user: SessionUser,
  options: { statuses?: string[]; take?: number } = {},
) {
  return prisma.application.findMany({
    where: {
      ...applicationScopeFor(user),
      ...(options.statuses ? { status: { in: options.statuses } } : {}),
    },
    select: APPLICATION_LIST_SELECT,
    orderBy: { createdAt: "desc" },
    ...(options.take ? { take: options.take } : {}),
  });
}

export async function getApplication(id: string, user: SessionUser) {
  return prisma.application.findFirst({
    where: { id, ...applicationScopeFor(user) },
    select: {
      ...APPLICATION_LIST_SELECT,
      detailsJson: true,
      decisionNotes: true,
      appointment: { select: { id: true, reference: true, startAt: true } },
      agent: {
        select: { id: true, timezone: true, user: { select: { fullName: true, email: true } } },
      },
      product: {
        select: {
          id: true,
          name: true,
          category: true,
          minCoverageAmount: true,
          maxCoverageAmount: true,
        },
      },
      events: {
        select: {
          id: true,
          fromStatus: true,
          toStatus: true,
          note: true,
          createdAt: true,
          actor: { select: { fullName: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
}

/** Agents a client can actually book, optionally narrowed to one product. */
export async function listBookableAgents(productId?: string) {
  return prisma.agentProfile.findMany({
    where: {
      acceptsNewClients: true,
      user: { isActive: true },
      // An agent with no working hours would show an empty picker.
      availabilityRules: { some: {} },
      ...(productId ? { products: { some: { productId } } } : {}),
    },
    select: {
      id: true,
      title: true,
      bio: true,
      timezone: true,
      slotDurationMinutes: true,
      user: { select: { fullName: true, email: true } },
      products: {
        select: { product: { select: { id: true, name: true, category: true } } },
      },
    },
    orderBy: { user: { fullName: "asc" } },
  });
}

export async function listActiveProducts() {
  return prisma.product.findMany({
    where: { isActive: true },
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      description: true,
      consultationMinutes: true,
      minCoverageAmount: true,
      maxCoverageAmount: true,
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
}

export async function listAllProducts() {
  return prisma.product.findMany({
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      description: true,
      isActive: true,
      consultationMinutes: true,
      minCoverageAmount: true,
      maxCoverageAmount: true,
      _count: { select: { applications: true, agents: true } },
    },
    orderBy: [{ isActive: "desc" }, { category: "asc" }, { name: "asc" }],
  });
}

export async function listCustomers() {
  return prisma.user.findMany({
    where: { role: "CUSTOMER", isActive: true },
    select: { id: true, fullName: true, email: true, phone: true },
    orderBy: { fullName: "asc" },
  });
}

/** Clients an agent has actually worked with — the useful default when filing. */
export async function listClientsOfAgent(agentProfileId: string) {
  const users = await prisma.user.findMany({
    where: {
      role: "CUSTOMER",
      isActive: true,
      OR: [
        { appointmentsAsCustomer: { some: { agentId: agentProfileId } } },
        { applicationsAsCustomer: { some: { agentId: agentProfileId } } },
      ],
    },
    select: { id: true, fullName: true, email: true },
    orderBy: { fullName: "asc" },
  });

  return users;
}

export async function getAgentProfileByUserId(userId: string) {
  return prisma.agentProfile.findUnique({
    where: { userId },
    select: {
      id: true,
      title: true,
      bio: true,
      timezone: true,
      licenseNumber: true,
      slotDurationMinutes: true,
      bufferMinutes: true,
      minNoticeHours: true,
      maxAdvanceDays: true,
      dailyBookingLimit: true,
      acceptsNewClients: true,
      availabilityRules: {
        select: { id: true, weekday: true, startMinute: true, endMinute: true },
        orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
      },
      timeOff: {
        where: { endAt: { gte: new Date() } },
        select: { id: true, startAt: true, endAt: true, reason: true },
        orderBy: { startAt: "asc" },
      },
      products: { select: { productId: true } },
    },
  });
}

export interface DashboardCounts {
  upcomingAppointments: number;
  pendingAppointments: number;
  openApplications: number;
  approvedApplications: number;
}

export async function getDashboardCounts(user: SessionUser): Promise<DashboardCounts> {
  const scope = appointmentScopeFor(user);
  const appScope = applicationScopeFor(user);
  const now = new Date();

  const [upcomingAppointments, pendingAppointments, openApplications, approvedApplications] =
    await Promise.all([
      prisma.appointment.count({
        where: { ...scope, startAt: { gte: now }, status: { in: ["PENDING", "CONFIRMED"] } },
      }),
      prisma.appointment.count({ where: { ...scope, status: "PENDING" } }),
      prisma.application.count({
        where: { ...appScope, status: { in: ["DRAFT", "SUBMITTED", "UNDER_REVIEW"] } },
      }),
      prisma.application.count({ where: { ...appScope, status: "APPROVED" } }),
    ]);

  return { upcomingAppointments, pendingAppointments, openApplications, approvedApplications };
}

/** An agent's bookings for one local day, used by the schedule screen. */
export async function getAgentDayAppointments(agentProfileId: string, from: Date, to: Date) {
  return prisma.appointment.findMany({
    where: {
      agentId: agentProfileId,
      startAt: { gte: from, lt: to },
      status: { in: BLOCKING_APPOINTMENT_STATUSES },
    },
    select: APPOINTMENT_LIST_SELECT,
    orderBy: { startAt: "asc" },
  });
}

/** Admin overview figures across the whole agency. */
export async function getAgencyOverview() {
  const now = new Date();

  const [
    agents,
    clients,
    upcoming,
    pending,
    applicationsByStatus,
    approvedPremium,
    busiestAgents,
  ] = await Promise.all([
    prisma.agentProfile.count({ where: { user: { isActive: true } } }),
    prisma.user.count({ where: { role: "CUSTOMER", isActive: true } }),
    prisma.appointment.count({
      where: { startAt: { gte: now }, status: { in: ["PENDING", "CONFIRMED"] } },
    }),
    prisma.appointment.count({ where: { status: "PENDING" } }),
    prisma.application.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.application.aggregate({
      where: { status: "APPROVED" },
      _sum: { premiumAmount: true, coverageAmount: true },
    }),
    prisma.appointment.groupBy({
      by: ["agentId"],
      where: { startAt: { gte: now }, status: { in: ["PENDING", "CONFIRMED"] } },
      _count: { _all: true },
      orderBy: { _count: { agentId: "desc" } },
      take: 5,
    }),
  ]);

  const agentNames = await prisma.agentProfile.findMany({
    where: { id: { in: busiestAgents.map((row) => row.agentId) } },
    select: { id: true, user: { select: { fullName: true } } },
  });

  const nameById = new Map(agentNames.map((agent) => [agent.id, agent.user.fullName]));

  return {
    agents,
    clients,
    upcoming,
    pending,
    applicationsByStatus: Object.fromEntries(
      applicationsByStatus.map((row) => [row.status, row._count._all]),
    ) as Record<string, number>,
    approvedPremiumTotal: approvedPremium._sum.premiumAmount ?? 0,
    approvedCoverageTotal: approvedPremium._sum.coverageAmount ?? 0,
    busiestAgents: busiestAgents.map((row) => ({
      agentId: row.agentId,
      name: nameById.get(row.agentId) ?? "Unknown",
      count: row._count._all,
    })),
  };
}
