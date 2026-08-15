import { requireRole } from "@/lib/auth";
import { formatDateTime, todayIn } from "@/lib/format";
import { toISODate } from "@/lib/timezone";
import { getAgentProfileByUserId, listActiveProducts } from "@/server/queries";
import {
  AgentProductsPanel,
  BookingSettingsForm,
  TimeOffPanel,
  WeeklyHoursEditor,
} from "@/components/availability-editor";
import { Card, EmptyState, PageHeader } from "@/components/ui";

export const metadata = { title: "Availability" };

export default async function AvailabilityPage() {
  const user = await requireRole("AGENT");

  const [profile, products] = await Promise.all([
    getAgentProfileByUserId(user.id),
    listActiveProducts(),
  ]);

  if (!profile) {
    return (
      <Card>
        <EmptyState
          title="Your agent profile is missing"
          description="Ask an administrator to finish setting up your account."
        />
      </Card>
    );
  }

  return (
    <>
      <PageHeader
        title="Availability"
        description="Everything that decides which times clients can book with you."
      />

      <div className="grid gap-6 lg:grid-cols-2 items-start">
        <div className="space-y-6">
          <WeeklyHoursEditor
            rules={profile.availabilityRules.map((rule) => ({
              weekday: rule.weekday,
              startMinute: rule.startMinute,
              endMinute: rule.endMinute,
            }))}
          />

          <TimeOffPanel
            todayISO={toISODate(todayIn(profile.timezone))}
            entries={profile.timeOff.map((entry) => ({
              id: entry.id,
              label: `${formatDateTime(entry.startAt, profile.timezone)} → ${formatDateTime(
                entry.endAt,
                profile.timezone,
              )}`,
              reason: entry.reason,
            }))}
          />
        </div>

        <div className="space-y-6">
          <BookingSettingsForm
            settings={{
              title: profile.title,
              bio: profile.bio ?? "",
              timezone: profile.timezone,
              slotDurationMinutes: profile.slotDurationMinutes,
              bufferMinutes: profile.bufferMinutes,
              minNoticeHours: profile.minNoticeHours,
              maxAdvanceDays: profile.maxAdvanceDays,
              dailyBookingLimit: profile.dailyBookingLimit,
              acceptsNewClients: profile.acceptsNewClients,
            }}
          />

          <AgentProductsPanel
            products={products.map((product) => ({
              id: product.id,
              name: product.name,
              category: product.category,
            }))}
            selectedIds={profile.products.map((link) => link.productId)}
          />
        </div>
      </div>
    </>
  );
}
