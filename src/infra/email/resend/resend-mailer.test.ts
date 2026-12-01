import { describe, expect, it, vi } from "vitest";
import { MailDeliveryError } from "../../../ports/mailer.ts";
import { createResendMailer } from "./resend-mailer.ts";

const msg = { to: "a@example.com", subject: "s", html: "h", text: "t" };

describe("resend mailer", () => {
  it("sends through Resend with the configured sender", async () => {
    // vi.fn() is a mock: it records calls so we can assert what the adapter sent.
    const send = vi.fn().mockResolvedValue({ data: { id: "1" }, error: null });
    await createResendMailer({
      client: { emails: { send } },
      from: "danance <no-reply@example.com>",
    }).send(msg);
    expect(send).toHaveBeenCalledWith({
      from: "danance <no-reply@example.com>",
      to: "a@example.com",
      subject: "s",
      html: "h",
      text: "t",
    });
  });

  it("raises MailDeliveryError when Resend reports an error", async () => {
    const send = vi
      .fn()
      .mockResolvedValue({ data: null, error: { message: "domain not verified" } });
    await expect(
      createResendMailer({ client: { emails: { send } }, from: "x" }).send(msg),
    ).rejects.toThrow(MailDeliveryError);
  });

  it("wraps a thrown network failure in MailDeliveryError", async () => {
    const send = vi.fn().mockRejectedValue(new Error("socket hang up"));
    await expect(
      createResendMailer({ client: { emails: { send } }, from: "x" }).send(msg),
    ).rejects.toThrow(MailDeliveryError);
  });
});
