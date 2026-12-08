// Email delivery placeholder. No provider is configured yet, so messages are
// written to the server log. Plug in Resend/SES/Postmark here.
export async function sendMail(to: string, subject: string, body: string) {
  console.info(`\n[mail] To: ${to}\n[mail] Subject: ${subject}\n${body}\n`);
}

export { appUrl } from "@/lib/urls";
