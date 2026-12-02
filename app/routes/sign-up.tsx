import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { AuthCard } from "~/components/auth-card";
import { GoogleButton, OrDivider } from "~/components/google-button";
import { useTurnstile } from "~/components/turnstile";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { es } from "~/i18n/es";
import {
  authClient,
  authErrorMessage,
  CAPTCHA_HEADER,
  VERIFICATION_CALLBACK,
} from "~/lib/auth-client";
import { textField } from "~/lib/form-data";
import { useRootData } from "~/lib/root-data";

export const meta = () => [{ title: es.meta.signUp }];

export default function SignUp() {
  const { publicConfig } = useRootData();
  const captcha = useTurnstile(publicConfig.turnstileSiteKey);
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // This form talks to Better Auth from the browser (not through a route action) because
  // the Turnstile challenge only runs with JavaScript anyway; the token travels in a header.
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!captcha.token) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.signUp.email(
      {
        name: textField(form, "name").trim(),
        email: textField(form, "email").trim(),
        password: textField(form, "password"),
        callbackURL: VERIFICATION_CALLBACK,
      },
      { headers: { [CAPTCHA_HEADER]: captcha.token } },
    );
    if (authError) {
      setError(authErrorMessage(authError));
      setPending(false);
      captcha.reset();
      return;
    }
    navigate("/verifica-tu-correo");
  }

  return (
    <AuthCard
      title={es.auth.signUp.title}
      description={es.auth.signUp.description}
      footer={
        <>
          {es.auth.signUp.haveAccount}{" "}
          <Link
            to="/ingresar"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {es.auth.signUp.signInLink}
          </Link>
        </>
      }
    >
      {publicConfig.googleEnabled && (
        <>
          <GoogleButton callbackURL="/" />
          <OrDivider />
        </>
      )}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">{es.fields.name}</Label>
          <Input id="name" name="name" autoComplete="name" required maxLength={100} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">{es.fields.email}</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="password">{es.fields.password}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            aria-describedby="password-hint"
          />
          <p id="password-hint" className="text-xs text-muted-foreground">
            {es.fields.passwordHint}
          </p>
        </div>
        {captcha.widget}
        <Button type="submit" size="lg" disabled={!captcha.token || pending}>
          {pending ? es.auth.signUp.submitting : es.auth.signUp.submit}
        </Button>
        {!captcha.token && (
          <p className="text-center text-xs text-muted-foreground">{es.auth.captchaPending}</p>
        )}
      </form>
    </AuthCard>
  );
}
