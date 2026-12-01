import { es } from "~/i18n/es";

export const meta = () => [{ title: es.meta.settings }];

/** Placeholder so the "Ajustes" link and `?next=/ajustes` work; Task 10 builds the page. */
export default function Settings() {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">{es.settings.title}</h1>
      <p className="text-sm text-muted-foreground">{es.settings.comingSoon}</p>
    </div>
  );
}
