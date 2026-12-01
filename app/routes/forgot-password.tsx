import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { AuthCard } from "~/components/auth-card";
import { useTurnstile } from "~/components/turnstile";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { es } from "~/i18n/es";
import { authClient, authErrorMessage, CAPTCHA_HEADER } from "~/lib/auth-client";
import { textField } from "~/lib/form-data";
import { useRootData } from "~/lib/root-data";

export const meta = () => [{ title: es.meta.forgotPassword }];

export default function ForgotPassword() {
  const { publicConfig } = useRootData();
  const captcha = useTurnstile(publicConfig.turnstileSiteKey);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!captcha.token) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.requestPasswordReset(
      // The emailed link goes through Better Auth, which checks the token and then sends
      // the browser to this page with `?token=...` (or `?error=...` when it is not valid).
      { email: textField(form, "email").trim(), redirectTo: "/restablecer-contrasena" },
      { headers: { [CAPTCHA_HEADER]: captcha.token } },
    );
    setPending(false);
    if (authError) {
      setError(authErrorMessage(authError));
      captcha.reset();
      return;
    }
    setSent(true);
  }

  const backLink = (
    <Link to="/ingresar" className="font-medium text-primary underline-offset-4 hover:underline">
      {es.auth.forgotPassword.backToSignIn}
    </Link>
  );

  return (
    <AuthCard
      title={es.auth.forgotPassword.title}
      description={es.auth.forgotPassword.description}
      footer={backLink}
    >
      {sent ? (
        // Account enumeration defense: the same message whether or not the email has an
        // account, so this form cannot be used to discover who uses danance.
        <Alert>
          <AlertDescription>{es.auth.forgotPassword.sent}</AlertDescription>
        </Alert>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">{es.fields.email}</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          {captcha.widget}
          <Button type="submit" size="lg" disabled={!captcha.token || pending}>
            {pending ? es.auth.forgotPassword.submitting : es.auth.forgotPassword.submit}
          </Button>
          {!captcha.token && (
            <p className="text-center text-xs text-muted-foreground">{es.auth.captchaPending}</p>
          )}
        </form>
      )}
    </AuthCard>
  );
}
