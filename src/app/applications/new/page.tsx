import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { listActiveProducts, listCustomers } from "@/server/queries";
import { NewApplicationForm } from "@/components/application-form";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "New application" };

export default async function NewApplicationPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string; productId?: string; appointmentId?: string }>;
}) {
  const user = await requireUser("/applications/new");

  // Clients do not file their own applications.
  if (user.role === "CUSTOMER") redirect("/applications");

  const { customerId, productId, appointmentId } = await searchParams;

  const [products, customers, agents] = await Promise.all([
    listActiveProducts(),
    listCustomers(),
    user.role === "ADMIN"
      ? prisma.agentProfile.findMany({
          where: { user: { isActive: true } },
          select: { id: true, user: { select: { fullName: true } } },
          orderBy: { user: { fullName: "asc" } },
        })
      : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader
        title="New policy application"
        description="Record the plan the client agreed to. It starts as a draft, so figures can still be adjusted before submission."
        actions={
          <Link href="/applications" className="btn btn-secondary btn-sm">
            ← All applications
          </Link>
        }
      />

      <div className="max-w-2xl">
        <NewApplicationForm
          products={products.map((product) => ({
            id: product.id,
            name: product.name,
            minCoverageAmount: product.minCoverageAmount,
            maxCoverageAmount: product.maxCoverageAmount,
          }))}
          customers={customers.map((customer) => ({
            id: customer.id,
            label: `${customer.fullName} — ${customer.email}`,
          }))}
          agents={agents.map((agent) => ({ id: agent.id, label: agent.user.fullName }))}
          defaults={{ customerId, productId, appointmentId }}
        />
      </div>
    </>
  );
}
