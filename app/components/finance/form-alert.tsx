import { Alert, AlertDescription } from "~/components/ui/alert";

/** A form-level error (not tied to one field), announced to screen readers when it appears. */
export function FormAlert({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
