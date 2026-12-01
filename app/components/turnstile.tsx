import { type ReactNode, useEffect, useRef, useState } from "react";

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

// The tiny slice of Cloudflare's global `turnstile` API we use. Declaring it ourselves (an
// "ambient" type) beats `any`: a typo in `render` or its options is a compile error.
type TurnstileApi = {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
      language: string;
      size: "flexible";
      theme: "auto";
    },
  ): string;
  remove(widgetId: string): void;
};

// `declare global` adds a property to the built-in Window type, so `window.turnstile` type
// checks without a cast.
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

// Module-level promise: every widget on the page shares one <script> download.
let scriptPromise: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => {
      if (window.turnstile) resolve(window.turnstile);
      else reject(new Error("turnstile script loaded without the turnstile global"));
    };
    script.onerror = () => {
      // Forget the failed attempt, so the next widget mount can try again.
      scriptPromise = undefined;
      reject(new Error("turnstile script failed to load"));
    };
    document.head.append(script);
  });
  return scriptPromise;
}

type TurnstileWidgetProps = {
  siteKey: string;
  /** Called with a fresh, single-use token once the visitor passes the challenge. */
  onToken: (token: string) => void;
  /** Called when the token expires or the challenge errors: the form must wait again. */
  onExpire: () => void;
};

/**
 * Cloudflare Turnstile challenge (a privacy-friendly CAPTCHA). Remount it (change its `key`)
 * after each submit: a token is single-use, so a retry needs a new one.
 */
export function TurnstileWidget({ siteKey, onToken, onExpire }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  // Refs hold the latest callbacks without re-running the effect (which would re-render the
  // widget and throw away a solved challenge) every time the parent re-renders.
  const onTokenRef = useRef(onToken);
  const onExpireRef = useRef(onExpire);
  onTokenRef.current = onToken;
  onExpireRef.current = onExpire;

  // useEffect only runs in the browser, after hydration: the server renders an empty box
  // (SSR has no `window`), then the client loads Cloudflare's script and draws the widget.
  useEffect(() => {
    let widgetId: string | undefined;
    let cancelled = false;
    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return;
        widgetId = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          callback: (token) => onTokenRef.current(token),
          "expired-callback": () => onExpireRef.current(),
          "error-callback": () => onExpireRef.current(),
          language: "es",
          size: "flexible",
          theme: "auto",
        });
      })
      .catch(() => onExpireRef.current());
    // Cleanup: runs on unmount (or before a re-run) and removes the widget's iframe.
    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [siteKey]);

  return (
    // Reserves the widget's height up front, so the form does not jump when it appears.
    <div ref={containerRef} className="min-h-[65px] w-full" />
  );
}

/**
 * Owns a Turnstile widget plus its current token. `reset()` throws the used token away and
 * mounts a new widget, which is required after every submit (tokens are single-use).
 */
export function useTurnstile(siteKey: string): {
  token: string | null;
  widget: ReactNode;
  reset: () => void;
} {
  const [token, setToken] = useState<string | null>(null);
  // Changing a component's `key` makes React unmount it and mount a fresh one.
  const [round, setRound] = useState(0);
  const widget = (
    <TurnstileWidget
      key={round}
      siteKey={siteKey}
      onToken={setToken}
      onExpire={() => setToken(null)}
    />
  );
  const reset = () => {
    setToken(null);
    setRound((value) => value + 1);
  };
  return { token, widget, reset };
}
