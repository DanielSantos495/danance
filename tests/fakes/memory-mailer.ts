import type { Mailer, MailMessage } from "../../src/ports/mailer.ts";

/**
 * Fake: a real, working in-memory implementation of the port (unlike a mock, which only
 * records calls). Tests inspect `sent` to assert which emails the app would have sent.
 */
export function createMemoryMailer(): Mailer & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return {
    sent,
    async send(message) {
      sent.push(message);
    },
  };
}
