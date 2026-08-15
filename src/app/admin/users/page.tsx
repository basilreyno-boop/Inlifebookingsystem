import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { ROLE_LABELS, type UserRole } from "@/lib/enums";
import { formatDate } from "@/lib/format";
import { listAllProducts } from "@/server/queries";
import {
  AgentProductsAdminForm,
  NewStaffUserForm,
  ToggleUserButton,
} from "@/components/admin-forms";
import { Badge, Card, EmptyState, PageHeader, SectionHeading } from "@/components/ui";

export const metadata = { title: "People" };

export default async function AdminUsersPage() {
  const admin = await requireRole("ADMIN");

  const [users, agents, products] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
        agentProfile: { select: { licenseNumber: true, acceptsNewClients: true } },
        _count: { select: { appointmentsAsCustomer: true, applicationsAsCustomer: true } },
      },
      orderBy: [{ role: "asc" }, { fullName: "asc" }],
    }),
    prisma.agentProfile.findMany({
      select: {
        id: true,
        user: { select: { fullName: true } },
        products: { select: { productId: true } },
      },
      orderBy: { user: { fullName: "asc" } },
    }),
    listAllProducts(),
  ]);

  return (
    <>
      <PageHeader
        title="People"
        description="Administrators, agents and clients. Deactivating someone signs them out immediately."
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] items-start">
        <Card padded={false}>
          {users.length === 0 ? (
            <EmptyState title="No accounts yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Activity</th>
                    <th>Joined</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <span className="font-medium">{user.fullName}</span>
                        <span className="subtle block text-xs">{user.email}</span>
                        {user.agentProfile ? (
                          <span className="subtle block text-xs tnum">
                            {user.agentProfile.licenseNumber}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={user.role === "ADMIN" ? "info" : user.role === "AGENT" ? "accent" : "neutral"}>
                            {ROLE_LABELS[user.role as UserRole] ?? user.role}
                          </Badge>
                          {user.isActive ? null : <Badge tone="danger">Inactive</Badge>}
                        </div>
                        {user.agentProfile && !user.agentProfile.acceptsNewClients ? (
                          <span className="subtle text-xs block mt-1">Not taking new clients</span>
                        ) : null}
                      </td>
                      <td className="text-xs">
                        {user.role === "CUSTOMER" ? (
                          <>
                            {user._count.appointmentsAsCustomer} booking
                            {user._count.appointmentsAsCustomer === 1 ? "" : "s"}
                            <span className="subtle block">
                              {user._count.applicationsAsCustomer} application
                              {user._count.applicationsAsCustomer === 1 ? "" : "s"}
                            </span>
                          </>
                        ) : (
                          <span className="subtle">—</span>
                        )}
                      </td>
                      <td className="subtle text-xs">{formatDate(user.createdAt)}</td>
                      <td className="text-right">
                        <ToggleUserButton
                          userId={user.id}
                          isActive={user.isActive}
                          // An admin locking themselves out would need database access to undo.
                          disabled={user.id === admin.id}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <NewStaffUserForm />

          <AgentProductsAdminForm
            agents={agents.map((agent) => ({
              id: agent.id,
              name: agent.user.fullName,
              productIds: agent.products.map((link) => link.productId),
            }))}
            products={products
              .filter((product) => product.isActive)
              .map((product) => ({ id: product.id, name: product.name }))}
          />
        </div>
      </div>

      <Card className="mt-6">
        <SectionHeading title="A note on deactivation" />
        <p className="muted text-sm">
          Deactivating an account blocks sign-in and invalidates existing sessions on the next
          request, but leaves their bookings and applications intact for the record.
        </p>
      </Card>
    </>
  );
}
