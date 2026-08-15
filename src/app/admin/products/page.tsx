import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { formatDuration, formatMoney } from "@/lib/format";
import { listAllProducts } from "@/server/queries";
import { ProductForm, ToggleProductButton } from "@/components/admin-forms";
import { Badge, Card, CategoryBadge, EmptyState, PageHeader } from "@/components/ui";

export const metadata = { title: "Products" };

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
}) {
  await requireRole("ADMIN");

  const { edit } = await searchParams;
  const products = await listAllProducts();
  const editing = products.find((product) => product.id === edit) ?? null;

  return (
    <>
      <PageHeader
        title="Products"
        description="What clients can book a consultation about, and the coverage limits that applications are checked against."
        actions={
          editing ? (
            <Link href="/admin/products" className="btn btn-secondary btn-sm">
              Cancel edit
            </Link>
          ) : null
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr] items-start">
        <ProductForm
          product={
            editing
              ? {
                  id: editing.id,
                  code: editing.code,
                  name: editing.name,
                  category: editing.category,
                  description: editing.description,
                  consultationMinutes: editing.consultationMinutes,
                  minCoverageAmount: editing.minCoverageAmount,
                  maxCoverageAmount: editing.maxCoverageAmount,
                  isActive: editing.isActive,
                }
              : null
          }
        />

        <Card padded={false}>
          {products.length === 0 ? (
            <EmptyState
              title="No products yet"
              description="Add the first one and agents can start taking bookings for it."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Coverage</th>
                    <th>Usage</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => (
                    <tr key={product.id}>
                      <td>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/admin/products?edit=${product.id}`}
                            className="font-medium underline"
                          >
                            {product.name}
                          </Link>
                          <CategoryBadge category={product.category} />
                          {product.isActive ? null : <Badge tone="neutral">Retired</Badge>}
                        </div>
                        <span className="subtle text-xs block mt-0.5 tnum">
                          {product.code}
                          {product.consultationMinutes
                            ? ` · ${formatDuration(product.consultationMinutes)}`
                            : ""}
                        </span>
                      </td>
                      <td className="tnum text-xs">
                        {product.minCoverageAmount > 0
                          ? formatMoney(product.minCoverageAmount)
                          : "No min"}
                        <span className="subtle block">
                          {product.maxCoverageAmount > 0
                            ? `to ${formatMoney(product.maxCoverageAmount)}`
                            : "no max"}
                        </span>
                      </td>
                      <td className="text-xs">
                        {product._count.agents} agent{product._count.agents === 1 ? "" : "s"}
                        <span className="subtle block">
                          {product._count.applications} application
                          {product._count.applications === 1 ? "" : "s"}
                        </span>
                      </td>
                      <td className="text-right">
                        <ToggleProductButton productId={product.id} isActive={product.isActive} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
