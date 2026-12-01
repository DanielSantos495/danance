import { MailCheck } from "lucide-react";
import { Link } from "react-router";
import { AuthCard } from "~/components/auth-card";
import { Button } from "~/components/ui/button";
import { es } from "~/i18n/es";

export const meta = () => [{ title: es.meta.checkEmail }];

/** Shown after sign-up: the account exists but stays locked until the email is confirmed. */
export default function CheckEmail() {
  return (
    <AuthCard title={es.auth.checkEmail.title}>
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-accent text-primary">
          <MailCheck aria-hidden="true" className="size-6" />
        </span>
        <p className="text-sm text-pretty">{es.auth.checkEmail.description}</p>
        <p className="text-xs text-pretty text-muted-foreground">
          {es.auth.checkEmail.notReceived}
        </p>
        <Button asChild variant="outline" size="lg" className="w-full">
          <Link to="/ingresar">{es.auth.checkEmail.backToSignIn}</Link>
        </Button>
      </div>
    </AuthCard>
  );
}
