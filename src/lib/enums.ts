/**
 * Domain enumerations.
 *
 * Prisma cannot express native enums on SQLite, so these string unions are the
 * single source of truth. Zod validates against them at every boundary and the
 * label maps drive the UI, so adding a value here surfaces everywhere at once.
 */

export const USER_ROLES = ["ADMIN", "AGENT", "CUSTOMER"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const APPOINTMENT_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Statuses that still occupy the agent's calendar. */
export const BLOCKING_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  "PENDING",
  "CONFIRMED",
  "COMPLETED",
];

export const APPOINTMENT_MODES = ["IN_PERSON", "VIDEO", "PHONE"] as const;
export type AppointmentMode = (typeof APPOINTMENT_MODES)[number];

export const APPLICATION_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "DECLINED",
  "WITHDRAWN",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const PRODUCT_CATEGORIES = [
  "LIFE",
  "HEALTH",
  "ACCIDENT",
  "EDUCATION",
  "RETIREMENT",
  "INVESTMENT",
] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const PAYMENT_FREQUENCIES = ["MONTHLY", "QUARTERLY", "SEMI_ANNUAL", "ANNUAL"] as const;
export type PaymentFrequency = (typeof PAYMENT_FREQUENCIES)[number];

export const CONTACT_PREFERENCES = ["EMAIL", "PHONE", "SMS"] as const;
export type ContactPreference = (typeof CONTACT_PREFERENCES)[number];

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Administrator",
  AGENT: "Agent",
  CUSTOMER: "Client",
};

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  PENDING: "Pending",
  CONFIRMED: "Confirmed",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  NO_SHOW: "No-show",
};

export const APPOINTMENT_MODE_LABELS: Record<AppointmentMode, string> = {
  IN_PERSON: "In person",
  VIDEO: "Video call",
  PHONE: "Phone call",
};

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  APPROVED: "Approved",
  DECLINED: "Declined",
  WITHDRAWN: "Withdrawn",
};

export const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = {
  LIFE: "Life",
  HEALTH: "Health",
  ACCIDENT: "Accident",
  EDUCATION: "Education",
  RETIREMENT: "Retirement",
  INVESTMENT: "Investment",
};

export const PAYMENT_FREQUENCY_LABELS: Record<PaymentFrequency, string> = {
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  SEMI_ANNUAL: "Semi-annual",
  ANNUAL: "Annual",
};

/** Payments made per year, used to annualise a premium. */
export const PAYMENTS_PER_YEAR: Record<PaymentFrequency, number> = {
  MONTHLY: 12,
  QUARTERLY: 4,
  SEMI_ANNUAL: 2,
  ANNUAL: 1,
};

export const WEEKDAY_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const WEEKDAY_SHORT_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

// ---------------------------------------------------------------------------
// Workflow rules
// ---------------------------------------------------------------------------

/**
 * Which application statuses may follow the current one. An empty list is a
 * terminal state.
 */
export const APPLICATION_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  DRAFT: ["SUBMITTED", "WITHDRAWN"],
  SUBMITTED: ["UNDER_REVIEW", "APPROVED", "DECLINED", "WITHDRAWN"],
  UNDER_REVIEW: ["APPROVED", "DECLINED", "WITHDRAWN"],
  APPROVED: [],
  DECLINED: [],
  WITHDRAWN: [],
};

export const APPOINTMENT_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["COMPLETED", "CANCELLED", "NO_SHOW"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

/** Statuses only an admin or the owning agent may set — never the client. */
export const STAFF_ONLY_APPLICATION_STATUSES: ApplicationStatus[] = [
  "UNDER_REVIEW",
  "APPROVED",
  "DECLINED",
];

export function isTerminalApplicationStatus(status: ApplicationStatus): boolean {
  return APPLICATION_TRANSITIONS[status].length === 0;
}

export function canTransitionApplication(
  from: ApplicationStatus,
  to: ApplicationStatus,
): boolean {
  return APPLICATION_TRANSITIONS[from].includes(to);
}

export function canTransitionAppointment(
  from: AppointmentStatus,
  to: AppointmentStatus,
): boolean {
  return APPOINTMENT_TRANSITIONS[from].includes(to);
}
