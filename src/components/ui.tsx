import type { ReactNode } from "react";
import {
  APPLICATION_STATUS_LABELS,
  APPOINTMENT_MODE_LABELS,
  APPOINTMENT_STATUS_LABELS,
  PRODUCT_CATEGORY_LABELS,
  type ApplicationStatus,
  type AppointmentMode,
  type AppointmentStatus,
  type ProductCategory,
} from "@/lib/enums";

type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger" | "accent";

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

const APPOINTMENT_TONES: Record<AppointmentStatus, BadgeTone> = {
  PENDING: "warning",
  CONFIRMED: "info",
  COMPLETED: "success",
  CANCELLED: "neutral",
  NO_SHOW: "danger",
};

export function AppointmentStatusBadge({ status }: { status: string }) {
  const key = (status in APPOINTMENT_TONES ? status : "PENDING") as AppointmentStatus;
  return <Badge tone={APPOINTMENT_TONES[key]}>{APPOINTMENT_STATUS_LABELS[key]}</Badge>;
}

const APPLICATION_TONES: Record<ApplicationStatus, BadgeTone> = {
  DRAFT: "neutral",
  SUBMITTED: "info",
  UNDER_REVIEW: "warning",
  APPROVED: "success",
  DECLINED: "danger",
  WITHDRAWN: "neutral",
};

export function ApplicationStatusBadge({ status }: { status: string }) {
  const key = (status in APPLICATION_TONES ? status : "DRAFT") as ApplicationStatus;
  return <Badge tone={APPLICATION_TONES[key]}>{APPLICATION_STATUS_LABELS[key]}</Badge>;
}

export function CategoryBadge({ category }: { category: string }) {
  const key = category as ProductCategory;
  return <Badge tone="accent">{PRODUCT_CATEGORY_LABELS[key] ?? category}</Badge>;
}

const MODE_ICONS: Record<AppointmentMode, string> = {
  IN_PERSON: "📍",
  VIDEO: "🎥",
  PHONE: "📞",
};

export function ModeLabel({ mode }: { mode: string }) {
  const key = (mode in MODE_ICONS ? mode : "VIDEO") as AppointmentMode;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span aria-hidden="true">{MODE_ICONS[key]}</span>
      {APPOINTMENT_MODE_LABELS[key]}
    </span>
  );
}

export function Card({
  children,
  className = "",
  padded = true,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return <div className={`card ${padded ? "card-padded" : ""} ${className}`}>{children}</div>;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="muted mt-1 text-sm max-w-2xl">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function SectionHeading({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {description ? <p className="muted text-sm mt-0.5">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="text-center py-12 px-6">
      <p className="font-medium">{title}</p>
      {description ? <p className="muted text-sm mt-1 max-w-md mx-auto">{description}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "neutral" | "accent" | "warning";
}) {
  const valueColor =
    tone === "accent"
      ? "text-teal-600 dark:text-teal-400"
      : tone === "warning"
        ? "text-amber-600 dark:text-amber-400"
        : "";

  return (
    <Card>
      <p className="subtle text-xs uppercase tracking-wide font-semibold">{label}</p>
      <p className={`text-2xl font-semibold mt-1.5 tnum ${valueColor}`}>{value}</p>
      {hint ? <p className="subtle text-xs mt-1">{hint}</p> : null}
    </Card>
  );
}

/** Label + control + error, so every form field looks and behaves the same. */
export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <label className="field-label" htmlFor={htmlFor}>
        {label}
        {required ? <span className="text-red-600 ml-0.5">*</span> : null}
      </label>
      {children}
      {error ? <p className="field-error">{error}</p> : null}
      {!error && hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

export function DescriptionList({
  items,
}: {
  items: { term: string; value: ReactNode }[];
}) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.term}>
          <dt className="subtle text-xs uppercase tracking-wide font-semibold">{item.term}</dt>
          <dd className="mt-0.5 text-sm">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Avatar({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <span
      aria-hidden="true"
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
      style={{ background: "var(--surface-sunken)", color: "var(--text-muted)" }}
    >
      {initials || "?"}
    </span>
  );
}
