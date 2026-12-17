import { useEffect, useRef, useState } from "react";
import { useActionData, useNavigation } from "react-router";

/**
 * A number that grows each time a form submission on this route finishes successfully.
 * Use it as a form's `key` so a saved form starts empty again.
 *
 * By default "successfully" means the action redirected (Post/Redirect/Get): a redirect
 * clears `useActionData()`, while a validation failure returns data. Routes whose actions
 * return `{ ok: true }` instead pass their own `succeeded` check.
 */
export function useResetKey(
  succeeded: (actionData: unknown) => boolean = (actionData) => actionData === undefined,
): number {
  const navigation = useNavigation();
  const actionData = useActionData();
  const [resetKey, setResetKey] = useState(0);
  // useRef: remembers "a submission was in flight" across renders without causing one.
  const wasSubmitting = useRef(false);

  useEffect(() => {
    if (navigation.state === "submitting") {
      wasSubmitting.current = true;
      return;
    }
    if (navigation.state === "idle" && wasSubmitting.current) {
      wasSubmitting.current = false;
      // A new `key` makes React unmount the old <form> and mount a fresh one, so every
      // uncontrolled input goes back to its defaultValue (React's "reset by key" pattern).
      if (succeeded(actionData)) setResetKey((key) => key + 1);
    }
  }, [navigation.state, actionData, succeeded]);

  return resetKey;
}
