import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/");

  const { next } = await searchParams;

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="text-center mb-8">
        <span
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-base font-bold text-white"
          style={{ background: "var(--color-brand-700)" }}
          aria-hidden="true"
        >
          in
        </span>
        <h1 className="text-2xl font-semibold mt-4">Inlife Booking</h1>
        <p className="muted text-sm mt-1">
          Consultations and policy applications, in one place.
        </p>
      </div>

      <LoginForm next={next} />

      <p className="muted text-sm text-center mt-6">
        New client?{" "}
        <Link href="/register" className="font-medium underline">
          Create an account
        </Link>
      </p>

      <div className="card card-padded mt-8 sunken">
        <p className="text-xs font-semibold uppercase tracking-wide subtle">Demo accounts</p>
        <ul className="mt-2 space-y-1 text-sm muted">
          <li>
            <span className="font-medium">Admin</span> · admin@inlife.example
          </li>
          <li>
            <span className="font-medium">Agent</span> · marco.reyes@inlife.example
          </li>
          <li>
            <span className="font-medium">Client</span> · jenny.lim@example.com
          </li>
        </ul>
        <p className="subtle text-xs mt-2">Password for all: Password123</p>
      </div>
    </div>
  );
}
