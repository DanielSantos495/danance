import { data, Form, useNavigation } from "react-router";
import { z } from "zod";
import {
  InvalidSecretError,
  InvalidSettingsError,
} from "@/application/settings/settings-use-cases";
import { getContainer } from "@/composition/container";
import { SECRET_PROVIDERS, type SecretProvider } from "@/domain/secrets/secret-provider";
import { AI_MODELS, BASE_CURRENCIES, THEMES } from "@/domain/settings/settings";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Switch } from "~/components/ui/switch";
import { es } from "~/i18n/es";
import { formatAmountForInput } from "~/lib/amount-input";
import {
  parseSettingsForm,
  type SettingsErrors,
  settingsIssuesToErrors,
} from "~/lib/forms/settings-form";
import { requireUser } from "~/lib/session.server";
import { themeCookieHeader } from "~/lib/theme.server";
import type { Route } from "./+types/settings";

export const meta = () => [{ title: es.meta.settings }];

// Loader: runs on the server for every GET of this page (and for the data fetch behind
// client-side navigations). Whatever it returns is serialized into the HTML and the
// `.data` response, so it must contain nothing the browser should not see.
export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { settings } = getContainer();
  const [current, secrets] = await Promise.all([
    settings.getSettings(user.id),
    settings.listSecrets(user.id),
  ]);
  return {
    // Decimal is a class instance and cannot cross the wire, so the amount travels as the
    // exact text the input will show.
    settings: { ...current, fixedIncomeAmount: formatAmountForInput(current.fixedIncomeAmount) },
    // SecretMeta is only { provider, last4, updatedAt }: the hint, never the value.
    secrets,
    timezones: Intl.supportedValuesOf("timeZone"),
  };
}

// One route, several forms: a hidden `intent` field says which one was submitted, like an
// action name in a Redux reducer. Zod's discriminatedUnion picks the right shape from it.
const intentSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("update-settings") }),
  z.object({
    intent: z.literal("save-secret"),
    provider: z.enum(SECRET_PROVIDERS),
    value: z.string(),
  }),
  z.object({ intent: z.literal("remove-secret"), provider: z.enum(SECRET_PROVIDERS) }),
]);

type ActionResult =
  | { intent: "update-settings"; ok: true }
  | { intent: "update-settings"; ok: false; errors: SettingsErrors }
  | { intent: "save-secret" | "remove-secret"; provider: SecretProvider; ok: boolean };

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(request);
  const form = await request.formData();
  const parsed = intentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) throw data("Invalid request", { status: 400 });
  const { settings } = getContainer();

  if (parsed.data.intent === "update-settings") {
    const result = parseSettingsForm(form);
    if (!result.ok) {
      return data<ActionResult>(
        { intent: "update-settings", ok: false, errors: result.errors },
        { status: 400 },
      );
    }
    try {
      await settings.updateSettings(user.id, result.patch);
    } catch (error) {
      if (error instanceof InvalidSettingsError) {
        return data<ActionResult>(
          { intent: "update-settings", ok: false, errors: settingsIssuesToErrors(error.issues) },
          { status: 400 },
        );
      }
      throw error;
    }
    const headers = new Headers();
    // The server renders <html data-theme> from this cookie, so keep it in step with the
    // value just saved in the database.
    if (result.patch.theme)
      headers.append("Set-Cookie", await themeCookieHeader(result.patch.theme));
    return data<ActionResult>({ intent: "update-settings", ok: true }, { headers });
  }

  const { provider } = parsed.data;
  if (parsed.data.intent === "remove-secret") {
    await settings.removeSecret(user.id, provider);
    return data<ActionResult>({ intent: "remove-secret", provider, ok: true });
  }
  try {
    await settings.saveSecret(user.id, provider, parsed.data.value);
  } catch (error) {
    // The result never echoes the submitted value back: write-only means it only goes in.
    if (error instanceof InvalidSecretError) {
      return data<ActionResult>({ intent: "save-secret", provider, ok: false }, { status: 400 });
    }
    throw error;
  }
  return data<ActionResult>({ intent: "save-secret", provider, ok: true });
}

const selectClass =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30 dark:[&>option]:bg-popover";

/** Label + control + hint/error, wired together for screen readers (id, aria-describedby). */
function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && (
        <p id={`${id}-note`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-note`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    // A <section> with aria-labelledby is a "region" landmark: assistive tech (and our
    // E2E tests) can find it by its heading.
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="font-heading text-lg font-medium">
          {title}
        </h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

type SecretMetaView = Route.ComponentProps["loaderData"]["secrets"][number];

/**
 * A write-only secret: the page can send a new value and delete it, but it can never show
 * it again. Only the last 4 characters come back from the server, as a hint.
 */
function SecretField({
  provider,
  label,
  meta,
  timezone,
  failed,
  pending,
}: {
  provider: SecretProvider;
  label: string;
  meta: SecretMetaView | undefined;
  timezone: string;
  failed: boolean;
  pending: boolean;
}) {
  const inputId = `secret-${provider}`;
  const updated = meta
    ? new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: timezone }).format(
        meta.updatedAt,
      )
    : null;
  return (
    <div className="flex flex-col gap-3">
      {meta && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
            {es.settings.secretSaved}
          </span>
          <span>
            {es.settings.secret.endsIn} <span className="font-mono">{meta.last4}</span>
          </span>
          <span className="text-muted-foreground">
            · {es.settings.secret.updatedOn(updated ?? "")}
          </span>
        </p>
      )}
      {/* `key` changes whenever the stored secret changes, so React throws away the old
          <input> (and the text typed in it) instead of keeping it around in the page. */}
      <Form
        method="post"
        key={`${provider}:${meta ? meta.updatedAt.getTime() : "none"}`}
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
      >
        <input type="hidden" name="intent" value="save-secret" />
        <input type="hidden" name="provider" value={provider} />
        <div className="flex-1">
          <Field
            id={inputId}
            label={label}
            hint={es.settings.secret.writeOnly}
            error={failed ? es.settings.secretErrors.invalid : undefined}
          >
            {/* type="password" hides the characters; autocomplete="off" stops the browser
                from offering to store or fill an API key like a login password. */}
            <Input
              id={inputId}
              name="value"
              type="password"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={failed || undefined}
              aria-describedby={`${inputId}-note`}
            />
          </Field>
        </div>
        <Button type="submit" variant={meta ? "outline" : "default"} disabled={pending}>
          {meta ? es.settings.secret.replace : es.settings.secret.save}
        </Button>
      </Form>
      {meta && (
        <Form method="post">
          <input type="hidden" name="intent" value="remove-secret" />
          <input type="hidden" name="provider" value={provider} />
          <Button type="submit" variant="destructive" size="sm" disabled={pending}>
            {es.settings.secret.remove}
          </Button>
        </Form>
      )}
    </div>
  );
}

export default function Settings({ loaderData, actionData }: Route.ComponentProps) {
  const { settings, secrets, timezones } = loaderData;
  const navigation = useNavigation();
  const result = actionData as ActionResult | undefined;
  const submittingIntent = navigation.formData?.get("intent");
  const savingSettings = submittingIntent === "update-settings";
  const secretPending = navigation.state !== "idle" && !savingSettings;
  const errors: SettingsErrors =
    result?.intent === "update-settings" && !result.ok ? result.errors : {};
  const secretFailed = (provider: SecretProvider) =>
    result?.intent === "save-secret" && result.provider === provider && !result.ok;
  const secretFor = (provider: SecretProvider) => secrets.find((s) => s.provider === provider);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
          {es.settings.title}
        </h1>
        <p className="text-sm text-muted-foreground">{es.settings.description}</p>
      </header>

      {result?.intent === "update-settings" && result.ok && (
        <Alert>
          <AlertDescription>{es.settings.saved}</AlertDescription>
        </Alert>
      )}

      <Form id="settings-form" method="post" className="flex flex-col gap-6">
        <input type="hidden" name="intent" value="update-settings" />

        <Section id="general" title={es.settings.general.title}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="baseCurrency"
              label={es.settings.general.baseCurrency}
              error={errors.baseCurrency}
            >
              <select
                id="baseCurrency"
                name="baseCurrency"
                defaultValue={settings.baseCurrency}
                className={selectClass}
              >
                {BASE_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {es.settings.currencies[code]}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="theme" label={es.settings.general.theme} error={errors.theme}>
              <select id="theme" name="theme" defaultValue={settings.theme} className={selectClass}>
                {THEMES.map((theme) => (
                  <option key={theme} value={theme}>
                    {es.theme[theme]}
                  </option>
                ))}
              </select>
            </Field>
            <div className="sm:col-span-2">
              <Field id="timezone" label={es.settings.general.timezone} error={errors.timezone}>
                <select
                  id="timezone"
                  name="timezone"
                  defaultValue={settings.timezone}
                  aria-invalid={errors.timezone ? true : undefined}
                  className={selectClass}
                >
                  {timezones.map((zone) => (
                    <option key={zone} value={zone}>
                      {zone}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
        </Section>

        <Section
          id="fixed-income"
          title={es.settings.fixedIncome.title}
          description={es.settings.fixedIncome.description}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="fixedIncomeAmount"
              label={es.settings.fixedIncome.amount}
              hint={es.settings.fixedIncome.amountHint}
              error={errors.fixedIncomeAmount}
            >
              {/* type="text" + inputMode="decimal": a number input would reject "8.000.000"
                  and parse by the browser's locale; we parse es-CO ourselves on the server. */}
              <Input
                id="fixedIncomeAmount"
                name="fixedIncomeAmount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={settings.fixedIncomeAmount}
                aria-invalid={errors.fixedIncomeAmount ? true : undefined}
                aria-describedby="fixedIncomeAmount-note"
              />
            </Field>
            <Field
              id="fixedIncomeDay"
              label={es.settings.fixedIncome.day}
              error={errors.fixedIncomeDay}
            >
              <Input
                id="fixedIncomeDay"
                name="fixedIncomeDay"
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
                defaultValue={settings.fixedIncomeDay ?? ""}
                aria-invalid={errors.fixedIncomeDay ? true : undefined}
                aria-describedby={errors.fixedIncomeDay ? "fixedIncomeDay-note" : undefined}
              />
            </Field>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3">
              {/* Radix Switch renders a hidden checkbox inside forms, so `name` works: it
                  submits "on" when checked and nothing when unchecked. */}
              <Switch
                id="fixedIncomeAuto"
                name="fixedIncomeAuto"
                defaultChecked={settings.fixedIncomeAuto}
              />
              <Label htmlFor="fixedIncomeAuto">{es.settings.fixedIncome.auto}</Label>
            </div>
            {errors.fixedIncomeAuto && (
              <p className="text-sm text-destructive">{errors.fixedIncomeAuto}</p>
            )}
          </div>
        </Section>

        <Section
          id="leftovers"
          title={es.settings.leftovers.title}
          description={es.settings.leftovers.description}
        >
          <div className="max-w-48">
            <Field
              id="reviewEveryDays"
              label={es.settings.leftovers.reviewEveryDays}
              error={errors.reviewEveryDays}
            >
              <Input
                id="reviewEveryDays"
                name="reviewEveryDays"
                type="number"
                inputMode="numeric"
                min={1}
                max={90}
                defaultValue={settings.reviewEveryDays}
                aria-invalid={errors.reviewEveryDays ? true : undefined}
                aria-describedby={errors.reviewEveryDays ? "reviewEveryDays-note" : undefined}
              />
            </Field>
          </div>
        </Section>
      </Form>

      {/* Secret forms are separate <Form>s, each with its own intent, so saving a key never
          touches the preferences above. */}
      {/* The model <select> lives outside the settings <Form> (HTML forbids nested forms, and
          the API key below needs its own), so the `form` attribute links it to that form by id. */}
      <Section id="ai" title={es.settings.ai.title} description={es.settings.ai.description}>
        <div className="max-w-sm">
          <Field id="aiModel" label={es.settings.ai.model} error={errors.aiModel}>
            <select
              id="aiModel"
              name="aiModel"
              form="settings-form"
              defaultValue={settings.aiModel}
              className={selectClass}
            >
              {AI_MODELS.map((model) => (
                <option key={model} value={model}>
                  {es.settings.models[model]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <SecretField
          provider="anthropic"
          label={es.settings.ai.apiKey}
          meta={secretFor("anthropic")}
          timezone={settings.timezone}
          failed={secretFailed("anthropic")}
          pending={secretPending}
        />
      </Section>
      <Section
        id="market"
        title={es.settings.market.title}
        description={es.settings.market.description}
      >
        <SecretField
          provider="profit"
          label={es.settings.market.token}
          meta={secretFor("profit")}
          timezone={settings.timezone}
          failed={secretFailed("profit")}
          pending={secretPending}
        />
      </Section>

      <div>
        <Button type="submit" form="settings-form" size="lg" disabled={savingSettings}>
          {savingSettings ? es.settings.saving : es.settings.save}
        </Button>
      </div>
    </div>
  );
}
