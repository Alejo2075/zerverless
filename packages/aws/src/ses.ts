import { SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2";

export function createSesClient(): SESv2Client {
  return new SESv2Client({});
}

export interface SendEmailInput {
  from: string;
  to: string;
  subject: string;
  text: string;
}

/** Plain-text send — workspace invitations only need plain text, not HTML. */
export async function sendEmail(client: SESv2Client, input: SendEmailInput): Promise<void> {
  await client.send(
    new SendEmailCommand({
      FromEmailAddress: input.from,
      Destination: { ToAddresses: [input.to] },
      Content: { Simple: { Subject: { Data: input.subject }, Body: { Text: { Data: input.text } } } },
    }),
  );
}
