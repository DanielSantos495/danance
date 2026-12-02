import type { MailMessage } from "../../../ports/mailer.ts";

type AuthEmailInput = { name: string; url: string };
type Template = Omit<MailMessage, "to">;

// HTML escaping: user-controlled text (a name like "<script>...") must never reach the
// markup as-is, or it becomes XSS / HTML injection in the recipient's mail client.
// `&` goes first so we don't double-escape the entities we add afterwards.
function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

type Copy = { subject: string; heading: string; intro: string; button: string; outro: string };

// Mail clients ignore most <style> blocks, so styles are inlined on each element.
function render({ name, url }: AuthEmailInput, copy: Copy): Template {
  const safeName = escapeHtml(name);
  const safeUrl = escapeHtml(url);
  const html = `<!doctype html>
<html lang="es-CO">
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b;">
    <div style="max-width:480px;margin:0 auto;padding:32px;background:#ffffff;border-radius:8px;">
      <h1 style="margin:0 0 16px;font-size:20px;">${copy.heading}</h1>
      <p style="margin:0 0 16px;line-height:1.5;">Hola ${safeName},</p>
      <p style="margin:0 0 24px;line-height:1.5;">${copy.intro}</p>
      <p style="margin:0 0 24px;">
        <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background:#18181b;color:#ffffff;text-decoration:none;border-radius:6px;">${copy.button}</a>
      </p>
      <p style="margin:0 0 8px;font-size:13px;color:#52525b;">Si el botón no funciona, copia y pega este enlace en tu navegador:</p>
      <p style="margin:0 0 24px;font-size:13px;word-break:break-all;"><a href="${safeUrl}" style="color:#2563eb;">${safeUrl}</a></p>
      <p style="margin:0;font-size:13px;color:#52525b;">${copy.outro}</p>
    </div>
  </body>
</html>`;
  // Multipart: clients that cannot (or are set not to) render HTML show the plain text.
  // Plain text is not HTML, so nothing to escape; we only drop angle brackets from the
  // name so a hostile name cannot smuggle tag-like text into clients that sniff markup.
  const plainName = name.replace(/[<>]/g, "");
  const text = [
    `Hola ${plainName},`,
    "",
    copy.intro,
    "",
    `${copy.button}: ${url}`,
    "",
    copy.outro,
  ].join("\n");
  return { subject: copy.subject, html, text };
}

/** Email asking a new user to confirm their address via `url`. */
export function verificationEmail(input: AuthEmailInput): Template {
  return render(input, {
    subject: "Confirma tu correo en danance",
    heading: "Confirma tu correo",
    intro: "Gracias por crear tu cuenta en danance. Confirma tu correo electrónico para empezar.",
    button: "Confirmar correo",
    outro: "Si no creaste esta cuenta, puedes ignorar este mensaje.",
  });
}

/** Email with the password-reset link `url`. */
export function passwordResetEmail(input: AuthEmailInput): Template {
  return render(input, {
    subject: "Restablece tu contraseña de danance",
    heading: "Restablece tu contraseña",
    intro: "Recibimos una solicitud para restablecer la contraseña de tu cuenta en danance.",
    button: "Restablecer contraseña",
    outro: "Si no la solicitaste, puedes ignorar este mensaje: tu contraseña no cambiará.",
  });
}
