import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { RegisterForm } from "./register-form";

export const metadata = { title: "Create an account" };

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect("/");

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="text-center mb-8">
        <h1 className="text-2xl font-semibold">Create your account</h1>
        <p className="muted text-sm mt-1">
          Book a consultation with an Inlife agent and follow your application through.
        </p>
      </div>

      <RegisterForm />

      <p className="muted text-sm text-center mt-6">
        Already registered?{" "}
        <Link href="/login" className="font-medium underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
