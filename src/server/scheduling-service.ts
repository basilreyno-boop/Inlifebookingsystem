import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { BLOCKING_APPOINTMENT_STATUSES } from "@/lib/enums";
import {
  BOOKABILITY_MESSAGES,
  DAY_MS,
  checkBookable,
  generateSlots,
  groupSlotsByDay,
  type Interval,
  type SchedulingPolicy,
  type Slot,
  type WeeklyRule,
} from "@/lib/scheduling";
import { addDays, civilDateIn, fromISODate, zonedTimeToUtc, type CivilDate } from "@/lib/timezone";

/**
 * Either the shared client or a transaction client. Booking reads must be able
 * to run inside the same transaction as the write they guard, otherwise two
 * concurrent requests can both observe a free slot and both take it.
 */
export type Db = Prisma.TransactionClient | typeof prisma;

export interface AgentSchedulingContext {
  policy: SchedulingPolicy;
  rules: WeeklyRule[];
  busy: Interval[];
  timeOff: Interval[];
}

/**
 * Everything the engine needs to decide on times for one agent over one range.
 *
 * The range is padded by a day on both sides so that an appointment starting
 * just outside it still blocks the slots it overlaps.
 */
export async function getAgentSchedulingContext(params: {
  agentId: string;
  rangeStart: Date;
  rangeEnd: Date;
  /** Overrides the agent's default consultation length (per-product). */
  durationMinutes?: number;
  /** An appointment to ignore — used when rescheduling so it does not block itself. */
  excludeAppointmentId?: string;
  db?: Db;
}): Promise<AgentSchedulingContext | null> {
  const { agentId, rangeStart, rangeEnd, durationMinutes, excludeAppointmentId } = params;
  const db = params.db ?? prisma;

  const agent = await db.agentProfile.findUnique({
    where: { id: agentId },
    include: { availabilityRules: true },
  });
  if (!agent) return null;

  const queryStart = new Date(rangeStart.getTime() - DAY_MS);
  const queryEnd = new Date(rangeEnd.getTime() + DAY_MS);

  const [appointments, timeOff] = await Promise.all([
    db.appointment.findMany({
      where: {
        agentId,
        status: { in: BLOCKING_APPOINTMENT_STATUSES },
        startAt: { lt: queryEnd },
        endAt: { gt: queryStart },
        ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
      },
      select: { startAt: true, endAt: true },
    }),
    db.timeOff.findMany({
      where: { agentId, startAt: { lt: queryEnd }, endAt: { gt: queryStart } },
      select: { startAt: true, endAt: true },
    }),
  ]);

  return {
    policy: {
      timezone: agent.timezone,
      slotDurationMinutes: durationMinutes ?? agent.slotDurationMinutes,
      bufferMinutes: agent.bufferMinutes,
      minNoticeHours: agent.minNoticeHours,
      maxAdvanceDays: agent.maxAdvanceDays,
      dailyBookingLimit: agent.dailyBookingLimit,
    },
    rules: agent.availabilityRules.map((rule) => ({
      weekday: rule.weekday,
      startMinute: rule.startMinute,
      endMinute: rule.endMinute,
    })),
    busy: appointments.map((a) => ({ start: a.startAt.getTime(), end: a.endAt.getTime() })),
    timeOff: timeOff.map((t) => ({ start: t.startAt.getTime(), end: t.endAt.getTime() })),
  };
}

/** How long a consultation with this agent about this product runs. */
export async function resolveDurationMinutes(
  agentId: string,
  productId?: string | null,
  db: Db = prisma,
): Promise<number> {
  const [agent, product] = await Promise.all([
    db.agentProfile.findUnique({ where: { id: agentId }, select: { slotDurationMinutes: true } }),
    productId
      ? db.product.findUnique({ where: { id: productId }, select: { consultationMinutes: true } })
      : Promise.resolve(null),
  ]);

  return product?.consultationMinutes ?? agent?.slotDurationMinutes ?? 45;
}

export interface AvailabilityResult {
  timezone: string;
  durationMinutes: number;
  days: { date: string; slots: { startAt: string; label: string }[] }[];
}

/** Bookable slots for an agent, grouped by local day and ready to serialise. */
export async function getAvailableSlots(params: {
  agentId: string;
  productId?: string | null;
  /** First local day to search from. Defaults to today in the agent's timezone. */
  from?: string;
  days: number;
  now?: Date;
  excludeAppointmentId?: string;
}): Promise<AvailabilityResult | null> {
  const now = params.now ?? new Date();
  const durationMinutes = await resolveDurationMinutes(params.agentId, params.productId);

  const agent = await prisma.agentProfile.findUnique({
    where: { id: params.agentId },
    select: { timezone: true },
  });
  if (!agent) return null;

  const startDate: CivilDate =
    (params.from ? fromISODate(params.from) : null) ?? civilToday(agent.timezone, now);
  const rangeStart = zonedTimeToUtc(startDate, 0, agent.timezone);
  const rangeEnd = zonedTimeToUtc(addDays(startDate, params.days), 0, agent.timezone);

  const context = await getAgentSchedulingContext({
    agentId: params.agentId,
    rangeStart,
    rangeEnd,
    durationMinutes,
    excludeAppointmentId: params.excludeAppointmentId,
  });
  if (!context) return null;

  const slots = generateSlots({
    rangeStart,
    rangeEnd,
    now,
    rules: context.rules,
    busy: context.busy,
    timeOff: context.timeOff,
    policy: context.policy,
  });

  return {
    timezone: context.policy.timezone,
    durationMinutes,
    days: groupSlotsByDay(slots).map((day) => ({
      date: day.date,
      slots: day.slots.map((slot: Slot) => ({
        startAt: slot.start.toISOString(),
        label: slot.localTime,
      })),
    })),
  };
}

function civilToday(timezone: string, now: Date): CivilDate {
  return civilDateIn(now, timezone);
}

export interface BookabilityCheck {
  ok: boolean;
  /** Message suitable for showing to the person making the booking. */
  error?: string;
  durationMinutes: number;
  endAt: Date;
}

/**
 * Authoritative validation of one proposed start time.
 *
 * Call this inside the same transaction as the write. The slot list a client
 * holds can be seconds out of date, so this is what actually prevents two
 * clients from taking the same time.
 */
export async function verifyBookable(params: {
  agentId: string;
  productId?: string | null;
  startAt: Date;
  now?: Date;
  excludeAppointmentId?: string;
  /** Staff may book outside published hours; clients may not. */
  allowOutsideWorkingHours?: boolean;
  db?: Db;
}): Promise<BookabilityCheck> {
  const now = params.now ?? new Date();
  const db = params.db ?? prisma;
  const durationMinutes = await resolveDurationMinutes(params.agentId, params.productId, db);
  const endAt = new Date(params.startAt.getTime() + durationMinutes * 60_000);

  const context = await getAgentSchedulingContext({
    agentId: params.agentId,
    rangeStart: new Date(params.startAt.getTime() - DAY_MS),
    rangeEnd: new Date(endAt.getTime() + DAY_MS),
    durationMinutes,
    excludeAppointmentId: params.excludeAppointmentId,
    db,
  });

  if (!context) return { ok: false, error: "That agent no longer exists.", durationMinutes, endAt };

  const result = checkBookable({
    start: params.startAt,
    now,
    rules: context.rules,
    busy: context.busy,
    timeOff: context.timeOff,
    policy: context.policy,
  });

  if (result.ok) return { ok: true, durationMinutes, endAt };

  // Staff booking on a client's behalf may work around the published schedule,
  // but must never be allowed to double-book the agent.
  const isSchedulePreference =
    result.reason === "OUTSIDE_WORKING_HOURS" ||
    result.reason === "TOO_SOON" ||
    result.reason === "TOO_FAR_AHEAD" ||
    result.reason === "DAILY_LIMIT_REACHED";

  if (params.allowOutsideWorkingHours && isSchedulePreference) {
    return { ok: true, durationMinutes, endAt };
  }

  return {
    ok: false,
    error: result.reason ? BOOKABILITY_MESSAGES[result.reason] : "That time is not available.",
    durationMinutes,
    endAt,
  };
}
