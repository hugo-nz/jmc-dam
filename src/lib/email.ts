import { SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2";

let ses: SESv2Client | undefined;

/** Sends through Amazon SES (Sydney). EMAIL_DRIVER=log prints instead, for development. */
export async function sendEmail(to: string[], subject: string, text: string) {
  const recipients = [...new Set(to.filter(Boolean))];
  if (recipients.length === 0) return;
  if (process.env.EMAIL_DRIVER === "log" || !process.env.EMAIL_FROM) {
    console.log(`[email] to=${recipients.join(",")} subject="${subject}"\n${text}`);
    return;
  }
  ses ??= new SESv2Client({ region: process.env.AWS_REGION ?? "ap-southeast-2" });
  await ses.send(
    new SendEmailCommand({
      FromEmailAddress: process.env.EMAIL_FROM,
      Destination: { ToAddresses: recipients },
      Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: text } } } },
    }),
  );
}

export function appUrl(path: string) {
  return new URL(path, process.env.NEXTAUTH_URL ?? "http://localhost:3000").toString();
}
