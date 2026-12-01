import { MailDeliveryError, type Mailer } from "../../../ports/mailer.ts";

// Structural type: only the slice of the Resend SDK we use. Any object with this shape
// fits, so tests pass a tiny stub instead of the real client (no network).
export type ResendClient = {
  emails: {
    send(p: {
      from: string;
      to: string;
      subject: string;
      html: string;
      text: string;
    }): Promise<{ data: unknown; error: { message: string } | null }>;
  };
};

/** Adapter: implements the `Mailer` port on top of Resend's HTTP API. */
export function createResendMailer(options: { client: ResendClient; from: string }): Mailer {
  return {
    async send(message) {
      let result: Awaited<ReturnType<ResendClient["emails"]["send"]>>;
      try {
        result = await options.client.emails.send({ from: options.from, ...message });
      } catch (cause) {
        // Network-level failures throw; normalize them so callers handle one error type.
        throw new MailDeliveryError("Resend request failed", { cause });
      }
      // The SDK reports API-level failures in `error` instead of throwing.
      if (result.error)
        throw new MailDeliveryError(`Resend rejected the email: ${result.error.message}`);
    },
  };
}
