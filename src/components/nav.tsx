import Link from "next/link";
import { ROLE_LABELS, type UserRole } from "@/lib/enums";
import { logoutAction } from "@/server/actions/auth-actions";
import type { SessionUser } from "@/lib/auth";
import { Avatar } from "./ui";

interface NavItem {
  href: string;
  label: string;
}

/** Navigation is derived from the role, so nobody is shown a page they cannot open. */
function navItemsFor(role: UserRole): NavItem[] {
  if (role === "ADMIN") {
    return [
      { href: "/admin", label: "Overview" },
      { href: "/appointments", label: "Bookings" },
      { href: "/applications", label: "Applications" },
      { href: "/admin/products", label: "Products" },
      { href: "/admin/users", label: "People" },
    ];
  }

  if (role === "AGENT") {
    return [
      { href: "/schedule", label: "My schedule" },
      { href: "/appointments", label: "Bookings" },
      { href: "/applications", label: "Applications" },
      { href: "/book", label: "Book for a client" },
      { href: "/availability", label: "Availability" },
    ];
  }

  return [
    { href: "/appointments", label: "My bookings" },
    { href: "/applications", label: "My applications" },
    { href: "/book", label: "Book a consultation" },
  ];
}

export function TopNav({ user }: { user: SessionUser }) {
  const items = navItemsFor(user.role);

  return (
    <header
      className="border-b sticky top-0 z-20"
      style={{ background: "var(--surface-raised)", borderColor: "var(--border)" }}
    >
      <div className="mx-auto max-w-6xl px-4">
        <div className="flex h-14 items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2 font-semibold shrink-0">
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold text-white"
              style={{ background: "var(--color-brand-700)" }}
              aria-hidden="true"
            >
              in
            </span>
            <span className="hidden sm:inline">Inlife</span>
          </Link>

          <nav className="flex-1 overflow-x-auto" aria-label="Main">
            <ul className="flex items-center gap-1">
              {items.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="btn btn-ghost btn-sm whitespace-nowrap"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-2">
              <Avatar name={user.fullName} />
              <div className="leading-tight">
                <p className="text-sm font-medium">{user.fullName}</p>
                <p className="subtle text-xs">{ROLE_LABELS[user.role]}</p>
              </div>
            </div>
            <form action={logoutAction}>
              <button type="submit" className="btn btn-secondary btn-sm">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </div>
    </header>
  );
}
