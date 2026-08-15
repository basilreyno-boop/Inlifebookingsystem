"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { agentSettingsSchema, saveAvailabilitySchema, timeOffSchema } from "@/lib/validation";
import { clockToMinutes, fromISODate, zonedTimeToUtc } from "@/lib/timezone";
import { mergeIntervals } from "@/lib/scheduling";
import { actionError, actionSuccess, formList, parseForm, type ActionState } from "./shared";

/**
 * The agent profile the caller may edit: their own, or — for an admin — the one
 * named in the form.
 */
async function resolveEditableAgent(
  formData: FormData,
): Promise<{ ok: true; agentId: string; timezone: string } | { ok: false; error: string }> {
  const user = await requireUser();
  const requestedId = formData.get("agentId");

  const agentId =
    user.role === "ADMIN" && typeof requestedId === "string" && requestedId
      ? requestedId
      : user.agentProfileId;

  if (!agentId) return { ok: false, error: "Only agents have a schedule to edit." };

  if (user.role === "AGENT" && agentId !== user.agentProfileId) {
    return { ok: false, error: "You can only edit your own schedule." };
  }

  const agent = await prisma.agentProfile.findUnique({
    where: { id: agentId },
    select: { id: true, timezone: true },
  });

  if (!agent) return { ok: false, error: "That agent could not be found." };
  return { ok: true, agentId: agent.id, timezone: agent.timezone };
}

/**
 * Replace the whole weekly schedule.
 *
 * The form posts parallel `weekday` / `startTime` / `endTime` lists, one entry
 * per window, so removing a row is just not submitting it.
 */
export async function saveAvailabilityAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const agent = await resolveEditableAgent(formData);
  if (!agent.ok) return actionError(agent.error);

  const weekdays = formList(formData, "weekday");
  const startTimes = formList(formData, "startTime");
  const endTimes = formList(formData, "endTime");

  if (weekdays.length !== startTimes.length || weekdays.length !== endTimes.length) {
    return actionError("That schedule could not be read. Please try again.");
  }

  const rules: { weekday: number; startMinute: number; endMinute: number }[] = [];

  for (let i = 0; i < weekdays.length; i += 1) {
    const start = clockToMinutes(startTimes[i]);
    const end = clockToMinutes(endTimes[i]);
    const weekday = Number(weekdays[i]);

    // A blank row is how the UI expresses "no window today" — skip it silently.
    if (start === null || end === null) continue;
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
      return actionError("That schedule contained an invalid day.");
    }
    if (end <= start) {
      return actionError("Every window must end after it starts.");
    }

    rules.push({ weekday, startMinute: start, endMinute: end });
  }

  const parsed = saveAvailabilitySchema.safeParse({ rules });
  if (!parsed.success) return actionError("That schedule is not valid.");

  // Collapse same-day windows that overlap so the stored schedule stays tidy.
  const normalised = normaliseRules(parsed.data.rules);

  await prisma.$transaction([
    prisma.availabilityRule.deleteMany({ where: { agentId: agent.agentId } }),
    prisma.availabilityRule.createMany({
      data: normalised.map((rule) => ({ ...rule, agentId: agent.agentId })),
    }),
  ]);

  revalidatePath("/schedule");
  revalidatePath("/book");
  return actionSuccess(
    normalised.length === 0
      ? "Schedule cleared — you will not appear as available."
      : `Schedule saved with ${normalised.length} window${normalised.length === 1 ? "" : "s"}.`,
  );
}

function normaliseRules(
  rules: { weekday: number; startMinute: number; endMinute: number }[],
): { weekday: number; startMinute: number; endMinute: number }[] {
  const byDay = new Map<number, { start: number; end: number }[]>();

  for (const rule of rules) {
    const bucket = byDay.get(rule.weekday) ?? [];
    bucket.push({ start: rule.startMinute, end: rule.endMinute });
    byDay.set(rule.weekday, bucket);
  }

  return [...byDay.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([weekday, windows]) =>
      mergeIntervals(windows).map((window) => ({
        weekday,
        startMinute: window.start,
        endMinute: window.end,
      })),
    );
}

export async function addTimeOffAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const agent = await resolveEditableAgent(formData);
  if (!agent.ok) return actionError(agent.error);

  const parsed = parseForm(timeOffSchema, formData);
  if (!parsed.ok) return parsed.state;

  const { startDate, startTime, endDate, endTime, reason } = parsed.data;

  const start = fromISODate(startDate);
  const end = fromISODate(endDate);
  if (!start || !end) return actionError("Enter valid dates.");

  // Interpreted in the agent's timezone, not the server's.
  const startAt = zonedTimeToUtc(start, clockToMinutes(startTime) ?? 0, agent.timezone);
  const endAt = zonedTimeToUtc(end, clockToMinutes(endTime) ?? 0, agent.timezone);

  if (endAt <= startAt) {
    return actionError("Time off must end after it starts.", {
      endDate: "This must be after the start.",
    });
  }

  const clashing = await prisma.appointment.count({
    where: {
      agentId: agent.agentId,
      status: { in: ["PENDING", "CONFIRMED"] },
      startAt: { lt: endAt },
      endAt: { gt: startAt },
    },
  });

  await prisma.timeOff.create({
    data: { agentId: agent.agentId, startAt, endAt, reason },
  });

  revalidatePath("/schedule");
  revalidatePath("/book");

  // Blocking the time is still the right outcome; the agent just needs to know
  // there are bookings inside it to move.
  return actionSuccess(
    clashing > 0
      ? `Time off saved — but ${clashing} booking${clashing === 1 ? "" : "s"} already sit inside it. Reschedule or cancel them.`
      : "Time off saved.",
  );
}

export async function deleteTimeOffAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const timeOffId = formData.get("timeOffId");

  if (typeof timeOffId !== "string" || !timeOffId) {
    return actionError("That time off entry could not be found.");
  }

  const entry = await prisma.timeOff.findUnique({
    where: { id: timeOffId },
    select: { id: true, agent: { select: { id: true, userId: true } } },
  });

  if (!entry) return actionError("That time off entry could not be found.");

  const mayDelete = user.role === "ADMIN" || entry.agent.userId === user.id;
  if (!mayDelete) return actionError("You can only remove your own time off.");

  await prisma.timeOff.delete({ where: { id: entry.id } });

  revalidatePath("/schedule");
  revalidatePath("/book");
  return actionSuccess("Time off removed.");
}

export async function updateAgentSettingsAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const agent = await resolveEditableAgent(formData);
  if (!agent.ok) return actionError(agent.error);

  const parsed = parseForm(agentSettingsSchema, formData);
  if (!parsed.ok) return parsed.state;

  await prisma.agentProfile.update({
    where: { id: agent.agentId },
    data: parsed.data,
  });

  revalidatePath("/schedule");
  revalidatePath("/book");
  return actionSuccess("Booking settings saved.");
}

/** Products this agent is licensed to sell. Agents manage their own list. */
export async function setAgentProductsAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const agent = await resolveEditableAgent(formData);
  if (!agent.ok) return actionError(agent.error);

  const productIds = formList(formData, "productIds");

  const valid = await prisma.product.findMany({
    where: { id: { in: productIds }, isActive: true },
    select: { id: true },
  });

  await prisma.$transaction([
    prisma.agentProduct.deleteMany({ where: { agentId: agent.agentId } }),
    prisma.agentProduct.createMany({
      data: valid.map((product) => ({ agentId: agent.agentId, productId: product.id })),
    }),
  ]);

  revalidatePath("/schedule");
  revalidatePath("/book");
  return actionSuccess(`Now offering ${valid.length} product${valid.length === 1 ? "" : "s"}.`);
}
