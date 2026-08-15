import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

/**
 * Every role has its own home screen, so the root path just routes there rather
 * than duplicating a fourth dashboard.
 */
export default async function HomePage() {
  const user = await getCurrentUser();

  if (!user) redirect("/login");
  if (user.role === "ADMIN") redirect("/admin");
  if (user.role === "AGENT") redirect("/schedule");

  redirect("/appointments");
}
