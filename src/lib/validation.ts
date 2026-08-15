import { z } from "zod";
import {
  APPLICATION_STATUSES,
  APPOINTMENT_MODES,
  APPOINTMENT_STATUSES,
  CONTACT_PREFERENCES,
  PAYMENT_FREQUENCIES,
  PRODUCT_CATEGORIES,
  USER_ROLES,
} from "./enums";

/** Trimmed, non-empty string with a friendly message. */
const required = (label: string, max = 200) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} must be ${max} characters or fewer.`);

const optionalText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer.`)
    .optional()
    .transform((value) => (value ? value : undefined));

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Email is required.")
  .email("Enter a valid email address.")
  .toLowerCase();

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(200, "Password must be 200 characters or fewer.");

const phoneSchema = z
  .string()
  .trim()
  .regex(/^[+()\d][\d\s()-]{5,24}$/, "Enter a valid phone number.")
  .optional()
  .or(z.literal("").transform(() => undefined));

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a date in YYYY-MM-DD format.");

/**
 * Booleans arriving from a form.
 *
 * `z.coerce.boolean()` is wrong here: it follows JavaScript truthiness, so the
 * string "false" from a hidden input becomes `true`. An unchecked checkbox is
 * absent from the payload entirely, which lands as `undefined` and false.
 */
const checkboxSchema = z
  .union([z.boolean(), z.string(), z.undefined()])
  .transform((value) => {
    if (typeof value === "boolean") return value;
    if (value === undefined) return false;
    return ["true", "on", "1", "yes"].includes(value.trim().toLowerCase());
  });

/** An ISO instant that must parse to a real date. */
const instantSchema = z
  .string()
  .min(1, "A date and time is required.")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Enter a valid date and time.")
  .transform((value) => new Date(value));

/** Money entered as a decimal string, stored as whole minor units. */
const moneySchema = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .transform((value) => value.replace(/[,\s]/g, ""))
    .refine((value) => /^\d+(\.\d{1,2})?$/.test(value), `${label} must be a positive amount.`)
    .transform((value) => Math.round(Number(value) * 100));

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required."),
  next: z.string().optional(),
});

export const registerSchema = z
  .object({
    fullName: required("Full name", 120),
    email: emailSchema,
    phone: phoneSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

// ---------------------------------------------------------------------------
// Booking
// ---------------------------------------------------------------------------

export const slotQuerySchema = z.object({
  agentId: required("Agent"),
  productId: z.string().trim().optional(),
  /** First day to search from, in the agent's timezone. */
  from: isoDateSchema.optional(),
  days: z.coerce.number().int().min(1).max(60).default(14),
});

export const createBookingSchema = z.object({
  agentId: required("Agent"),
  productId: z.string().trim().min(1, "Choose a product."),
  /** ISO instant of the chosen slot start. */
  startAt: instantSchema,
  mode: z.enum(APPOINTMENT_MODES),
  customerNotes: optionalText(1000),
  /** Only staff booking on behalf of a client may set this. */
  customerId: z.string().trim().optional(),
});

export const rescheduleSchema = z.object({
  appointmentId: required("Appointment"),
  startAt: instantSchema,
  reason: optionalText(500),
});

export const cancelAppointmentSchema = z.object({
  appointmentId: required("Appointment"),
  reason: optionalText(500),
});

export const appointmentStatusSchema = z.object({
  appointmentId: required("Appointment"),
  status: z.enum(APPOINTMENT_STATUSES),
  note: optionalText(1000),
});

export const agentNotesSchema = z.object({
  appointmentId: required("Appointment"),
  agentNotes: optionalText(4000),
});

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

export const availabilityRuleSchema = z
  .object({
    weekday: z.coerce.number().int().min(0).max(6),
    startMinute: z.coerce.number().int().min(0).max(1439),
    endMinute: z.coerce.number().int().min(1).max(1440),
  })
  .refine((rule) => rule.endMinute > rule.startMinute, {
    message: "The end time must be after the start time.",
    path: ["endMinute"],
  });

export const saveAvailabilitySchema = z.object({
  rules: z.array(availabilityRuleSchema).max(21, "At most three windows per day."),
});

const clockSchema = z
  .string()
  .trim()
  .regex(/^\d{1,2}:\d{2}$/, "Enter a time as HH:MM.")
  .refine((value) => {
    const [hours, minutes] = value.split(":").map(Number);
    return hours <= 24 && minutes <= 59 && hours * 60 + minutes <= 1440;
  }, "Enter a time between 00:00 and 24:00.");

/**
 * Time off is entered as wall-clock date and time, deliberately kept separate
 * from the instant. The action converts it using the agent's own timezone —
 * parsing a `datetime-local` value directly would silently apply the server's
 * timezone instead.
 */
export const timeOffSchema = z.object({
  startDate: isoDateSchema,
  startTime: clockSchema,
  endDate: isoDateSchema,
  endTime: clockSchema,
  reason: optionalText(200),
});

export const agentSettingsSchema = z.object({
  title: required("Title", 80),
  bio: optionalText(1000),
  timezone: required("Timezone", 60).refine((value) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Enter a valid IANA timezone, e.g. Asia/Manila."),
  slotDurationMinutes: z.coerce
    .number()
    .int()
    .min(15, "Consultations must be at least 15 minutes.")
    .max(480, "Consultations must be 8 hours or shorter."),
  bufferMinutes: z.coerce.number().int().min(0).max(120),
  minNoticeHours: z.coerce.number().int().min(0).max(720),
  maxAdvanceDays: z.coerce.number().int().min(1).max(365),
  dailyBookingLimit: z.coerce.number().int().min(0).max(50),
  acceptsNewClients: checkboxSchema,
});

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------

export const createApplicationSchema = z.object({
  customerId: required("Client"),
  productId: required("Product"),
  agentId: z.string().trim().optional(),
  appointmentId: z.string().trim().optional(),
  coverageAmount: moneySchema("Coverage amount"),
  premiumAmount: moneySchema("Premium"),
  frequency: z.enum(PAYMENT_FREQUENCIES),
  effectiveDate: isoDateSchema.optional().or(z.literal("").transform(() => undefined)),
  beneficiaries: optionalText(2000),
  notes: optionalText(2000),
});

export const updateApplicationSchema = z.object({
  applicationId: required("Application"),
  coverageAmount: moneySchema("Coverage amount"),
  premiumAmount: moneySchema("Premium"),
  frequency: z.enum(PAYMENT_FREQUENCIES),
  effectiveDate: isoDateSchema.optional().or(z.literal("").transform(() => undefined)),
  beneficiaries: optionalText(2000),
  notes: optionalText(2000),
});

export const transitionApplicationSchema = z.object({
  applicationId: required("Application"),
  status: z.enum(APPLICATION_STATUSES),
  note: optionalText(1000),
});

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export const productSchema = z.object({
  productId: z.string().trim().optional(),
  code: required("Code", 24)
    .transform((value) => value.toUpperCase())
    .refine((value) => /^[A-Z0-9-]+$/.test(value), "Use letters, numbers and hyphens only."),
  name: required("Name", 120),
  category: z.enum(PRODUCT_CATEGORIES),
  description: required("Description", 1000),
  consultationMinutes: z
    .union([z.literal(""), z.coerce.number().int().min(15).max(480)])
    .optional()
    .transform((value) => (value === "" || value === undefined ? null : value)),
  minCoverageAmount: moneySchema("Minimum coverage"),
  maxCoverageAmount: moneySchema("Maximum coverage"),
  isActive: checkboxSchema,
});

export const createStaffUserSchema = z.object({
  fullName: required("Full name", 120),
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
  role: z.enum(USER_ROLES),
  licenseNumber: z.string().trim().max(40).optional(),
  timezone: z.string().trim().max(60).optional(),
});

export const toggleUserSchema = z.object({
  userId: required("User"),
  isActive: checkboxSchema,
});

export const agentProductsSchema = z.object({
  agentId: required("Agent"),
  productIds: z.array(z.string().trim().min(1)).default([]),
});

export const customerProfileSchema = z.object({
  dateOfBirth: isoDateSchema.optional().or(z.literal("").transform(() => undefined)),
  address: optionalText(200),
  city: optionalText(80),
  postalCode: z.string().trim().max(16).optional(),
  contactPref: z.enum(CONTACT_PREFERENCES).default("EMAIL"),
  notes: optionalText(1000),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Flatten a ZodError into `{ fieldName: firstMessage }` for form rendering. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};

  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    if (!result[key]) result[key] = issue.message;
  }

  return result;
}
