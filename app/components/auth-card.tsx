import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";

type AuthCardProps = {
  title: string;
  description?: string;
  children: ReactNode;
  /** Links under the card ("¿Ya tienes cuenta?..."). */
  footer?: ReactNode;
};

/** The card every public auth page renders inside the auth layout. */
export function AuthCard({ title, description, children, footer }: AuthCardProps) {
  return (
    <div className="flex flex-col gap-4">
      <Card className="shadow-sm [--card-spacing:--spacing(6)]">
        <CardHeader>
          {/* A real <h1>: each page has one main heading for screen readers and tests. */}
          <CardTitle>
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          </CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">{children}</CardContent>
      </Card>
      {footer && <div className="text-center text-sm text-muted-foreground">{footer}</div>}
    </div>
  );
}
