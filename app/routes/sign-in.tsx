import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { z } from "zod";
import { AuthCard } from "~/components/auth-card";
import { GoogleButton, OrDivider } from "~/components/google-button";
import { useTurnstile } from "~/components/turnstile";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { es } from "~/i18n/es";
import { authClient, authErrorMessage, CAPTCHA_HEADER } from "~/lib/auth-client";
import { textField } from "~/lib/form-data";
import { useRootData } from "~/lib/root-data";
import { pagePathFor, safeRedirectPath } from "~/lib/safe-redirect";
import type { Route } from "./+types/sign-in";

// The query string is user input too: Zod turns it into a typed object with safe defaults.
const searchSchema = z.object({
  next: z.string().optional(),
  // Better Auth appends `error=<CODE>` when an emailed link is invalid or expired.
  error: z.string().optional(),
  enlace: z.string().optional(),
  contrasena: z.string().optional(),
});

export const meta = () => [{ title: es.meta.signIn }];

export function loader({ request }: Route.LoaderArgs) {
  const search = searchSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  return {
    // Validated on the server, so the page only ever navigates to one of our own paths.
    // pagePathFor also repairs an old "/_.data"-style `next` into the page path.
    next: pagePathFor(new URL(safeRedirectPath(search.next), "http://localhost")),
    linkInvalid: search.error !== undefined || search.enlace === "verificacion",
    passwordChanged: search.contrasena === "actualizada",
  };
}

type Notice = { kind: "error" | "info"; text: string };

export default function SignIn({ loaderData }: Route.ComponentProps) {
  const { next, linkInvalid, passwordChanged } = loaderData;
  const { publicConfig } = useRootData();
  const captcha = useTurnstile(publicConfig.turnstileSiteKey);
  const [notice, setNotice] = useState<Notice | null>(() => {
    if (linkInvalid) return { kind: "info", text: es.auth.linkInvalid };
    if (passwordChanged) return { kind: "info", text: es.auth.signIn.passwordChanged };
    return null;
  });
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!captcha.token) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setNotice(null);
    const { error } = await authClient.signIn.email(
      {
        email: textField(form, "email").trim(),
        password: textField(form, "password"),
        // Better Auth's client follows this after a successful sign-in (a full page load,
        // so every loader re-runs with the new session cookie). It is also where the
        // re-sent verification link returns an unverified user.
        callbackURL: next,
      },
      { headers: { [CAPTCHA_HEADER]: captcha.token } },
    );
    if (!error) return;
    // 403 EMAIL_NOT_VERIFIED: the password was right but the email is unconfirmed; Better
    // Auth just emailed a fresh verification link (sendOnSignIn).
    if (error.status === 403 && error.code === "EMAIL_NOT_VERIFIED") {
      setNotice({ kind: "info", text: es.auth.signIn.verificationResent });
    } else {
      setNotice({ kind: "error", text: authErrorMessage(error) });
    }
    setPending(false);
    captcha.reset();
  }

  return (
    <AuthCard
      title={es.auth.signIn.title}
      description={es.auth.signIn.description}
      footer={
        <>
          {es.auth.signIn.noAccount}{" "}
          <Link
            to="/registro"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {es.auth.signIn.signUpLink}
          </Link>
        </>
      }
    >
      {notice && (
        <Alert variant={notice.kind === "error" ? "destructive" : "default"}>
          <AlertDescription>{notice.text}</AlertDescription>
        </Alert>
      )}
      {publicConfig.googleEnabled && (
        <>
          <GoogleButton callbackURL={next} />
          <OrDivider />
        </>
      )}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">{es.fields.email}</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="password">{es.fields.password}</Label>
            <Link
              to="/olvide-mi-contrasena"
              className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {es.auth.signIn.forgot}
            </Link>
          </div>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        {captcha.widget}
        <Button type="submit" size="lg" disabled={!captcha.token || pending}>
          {pending ? es.auth.signIn.submitting : es.auth.signIn.submit}
        </Button>
        {!captcha.token && (
          <p className="text-center text-xs text-muted-foreground">{es.auth.captchaPending}</p>
        )}
      </form>
    </AuthCard>
  );
}
