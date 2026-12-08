// Locked out? Gives the store owner a new temporary password.
//   npm run admin:reset                 the store's owner
//   npm run admin:reset -- you@site.com  a specific account
// The new password is printed once and must be changed at the next sign-in.
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { STORE_SLUG } from "@/lib/edition";
import { hashPassword } from "@/lib/auth/password";

async function main() {
  const email = process.argv.slice(2).find((a) => a.includes("@"))?.trim().toLowerCase();
  const user = email
    ? await db.user.findUnique({ where: { email } })
    : (await db.storeMember.findFirst({ where: { role: "OWNER", store: { slug: STORE_SLUG } }, include: { user: true }, orderBy: { createdAt: "asc" } }))?.user;
  if (!user) throw new Error(email ? `No account with the email ${email}` : "This store has no owner yet — run the app once so setup can create it.");
  const password = randomBytes(9).toString("base64url");
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password), mustChangePassword: true, status: "ACTIVE" } });
  console.log(`\nNew temporary password for ${user.email}:\n\n    ${password}\n\nSign in at /login — you'll be asked to choose a new password.\n`);
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error("[admin:reset] failed:", e instanceof Error ? e.message : e);
    await db.$disconnect();
    process.exit(1);
  });
