import { describe, expect, it } from "vitest";
import { passwordResetEmail, verificationEmail } from "./auth-emails.ts";

const url = "https://app.example.com/api/auth/verify-email?token=t&callbackURL=%2F";

describe.each([
  ["verification", verificationEmail, "Confirma tu correo en danance"],
  ["password reset", passwordResetEmail, "Restablece tu contraseña de danance"],
])("%s email", (_label, build, subject) => {
  it("has the pinned subject, the link and an escaped name", () => {
    const mail = build({ name: "<b>Ana</b>", url });
    expect(mail.subject).toBe(subject);
    expect(mail.html).toContain("&lt;b&gt;Ana&lt;/b&gt;");
    expect(mail.html).not.toContain("<b>Ana</b>");
    expect(mail.html).toContain("token=t&amp;callbackURL=%2F");
    expect(mail.text).toContain(url);
    expect(mail.text).not.toMatch(/<[a-z]/i);
  });

  it("cannot break out of the href attribute", () => {
    const mail = build({ name: "Ana", url: 'https://x.co/"><script>alert(1)</script>' });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&quot;&gt;&lt;script&gt;");
  });
});
