/** One outgoing email. Both `html` and `text` are required (multipart/alternative). */
export type MailMessage = { to: string; subject: string; html: string; text: string };

// Port: the app depends on this interface, not on Resend itself, so tests can pass a
// fake and production can pass the real adapter (like coding against a shared API
// contract instead of a specific vendor SDK).
export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** Thrown when an email could not be handed to the delivery provider. */
export class MailDeliveryError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "MailDeliveryError";
  }
}
