import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getCurrentUser } from "@/lib/auth";
import { TopNav } from "@/components/nav";

export const metadata: Metadata = {
  title: {
    default: "Inlife Booking",
    template: "%s · Inlife Booking",
  },
  description:
    "Consultation booking and policy application tracking for Inlife insurance agents and their clients.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();

  return (
    <html lang="en">
      <body>
        <a href="#main" className="sr-only-focusable btn btn-primary m-2">
          Skip to content
        </a>

        {user ? <TopNav user={user} /> : null}

        <main id="main" className="mx-auto max-w-6xl px-4 py-8">
          {children}
        </main>

        <footer className="mx-auto max-w-6xl px-4 pb-10">
          <p className="subtle text-xs">
            Inlife booking system · times are shown in each agent&apos;s local timezone
          </p>
        </footer>
      </body>
    </html>
  );
}
