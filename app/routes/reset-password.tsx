import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { z } from "zod";
import { AuthCard } from "~/components/auth-card";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { es } from "~/i18n/es";
import { authClient, authErrorMessage } from "~/lib/auth-client";
import { textField } from "~/lib/form-data";
import type { Route } from "./+types/reset-password";

const searchSchema = z.object({
  token: z.string().min(1).optional(),
  error: z.string().optional(),
});

export const meta = () => [{ title: es.meta.resetPassword }];

export function loader({ request }: Route.LoaderArgs) {
  const search = searchSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  // No usable token (missing, or Better Auth sent `?error=INVALID_TOKEN`): show the
  // "link no longer valid" message instead of a form that can only fail.
  const token = search.success && !search.data.error ? (search.data.token ?? null) : null;
  return { token };
}

export default function ResetPassword({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const [linkInvalid, setLinkInvalid] = useState(loaderData.token === null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loaderData.token) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    // No captcha here: the one-time token from the email already proves inbox access.
    const { error: authError } = await authClient.resetPassword({
      newPassword: textField(form, "newPassword"),
      token: loaderData.token,
    });
    setPending(false);
    if (!authError) {
      navigate("/ingresar?contrasena=actualizada");
      return;
    }
    if (authError.code === "INVALID_TOKEN") setLinkInvalid(true);
    else setError(authErrorMessage(authError));
  }

  if (linkInvalid) {
    return (
      <AuthCard title={es.auth.resetPassword.title}>
        <Alert>
          <AlertDescription>{es.auth.linkInvalid}</AlertDescription>
        </Alert>
        <Button asChild size="lg">
          <Link to="/olvide-mi-contrasena">{es.auth.resetPassword.requestNew}</Link>
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={es.auth.resetPassword.title} description={es.auth.resetPassword.description}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor="newPassword">{es.fields.newPassword}</Label>
          <Input
            id="newPassword"
            name="newPassword"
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
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? es.auth.resetPassword.submitting : es.auth.resetPassword.submit}
        </Button>
      </form>
    </AuthCard>
  );
}
