import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { ChangeTemporaryPasswordForm } from "@/components/auth-forms";
import { logoutAction } from "@/app/(auth)/actions";

export const metadata = { title: "Choose your password" };

export default async function ChangeTemporaryPasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.mustChangePassword) redirect("/dashboard");
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Choose your password</h1>
      <p className="mt-2 text-sm text-zinc-500">
        You signed in as <b>{user.email}</b> with a temporary password. Choose a new password to continue — the temporary one stops working.
      </p>
      <div className="mt-8"><ChangeTemporaryPasswordForm /></div>
      <form action={logoutAction} className="mt-6 text-center"><button className="text-sm text-zinc-500 hover:text-zinc-800">Sign out</button></form>
    </>
  );
}
