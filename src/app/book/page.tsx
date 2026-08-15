import { requireUser } from "@/lib/auth";
import { DEFAULT_TIMEZONE, todayIn } from "@/lib/format";
import { toISODate } from "@/lib/timezone";
import { listActiveProducts, listBookableAgents, listCustomers } from "@/server/queries";
import { BookingWizard } from "@/components/booking-wizard";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "Book a consultation" };

export default async function BookPage() {
  const user = await requireUser("/book");
  const isStaff = user.role !== "CUSTOMER";

  const [products, agentProfiles, customers] = await Promise.all([
    listActiveProducts(),
    listBookableAgents(),
    isStaff ? listCustomers() : Promise.resolve([]),
  ]);

  // An agent booking on a client's behalf should only see their own calendar.
  const visibleAgents =
    user.role === "AGENT"
      ? agentProfiles.filter((agent) => agent.id === user.agentProfileId)
      : agentProfiles;

  const agents = visibleAgents.map((agent) => ({
    id: agent.id,
    name: agent.user.fullName,
    title: agent.title,
    bio: agent.bio,
    timezone: agent.timezone,
    slotDurationMinutes: agent.slotDurationMinutes,
    productIds: agent.products.map((link) => link.product.id),
  }));

  return (
    <>
      <PageHeader
        title={isStaff ? "Book for a client" : "Book a consultation"}
        description={
          isStaff
            ? "Create a booking on behalf of a client. Staff bookings are confirmed immediately."
            : "Choose what you want to discuss, pick an agent, and take a time that suits you."
        }
      />

      <BookingWizard
        products={products}
        agents={agents}
        customers={customers}
        isStaff={isStaff}
        todayISO={toISODate(todayIn(DEFAULT_TIMEZONE))}
      />
    </>
  );
}
