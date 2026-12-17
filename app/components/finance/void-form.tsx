import { Form } from "react-router";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { es } from "~/i18n/es";

/**
 * "Anular" behind a disclosure: <details> opens without JavaScript, and the submit button
 * asks for confirmation when JavaScript is on (progressive enhancement: the form works
 * either way, the confirm is a bonus).
 */
export function VoidForm({
  intent,
  idName,
  id,
  action,
}: {
  intent: string;
  idName: string;
  id: string;
  action?: string;
}) {
  const reasonId = `reason-${id}`;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground underline-offset-4 hover:underline">
        {es.finance.void}
      </summary>
      <Form method="post" action={action} className="mt-2 flex flex-wrap items-end gap-2">
        <input type="hidden" name="intent" value={intent} />
        <input type="hidden" name={idName} value={id} />
        <div className="flex flex-col gap-1">
          <label htmlFor={reasonId} className="text-xs text-muted-foreground">
            {es.finance.voidReason}
          </label>
          <Input id={reasonId} name="reason" maxLength={200} className="h-8 w-48" />
        </div>
        <Button
          type="submit"
          variant="destructive"
          size="sm"
          onClick={(event) => {
            if (!window.confirm(es.finance.confirmVoid)) event.preventDefault();
          }}
        >
          {es.finance.void}
        </Button>
      </Form>
    </details>
  );
}
