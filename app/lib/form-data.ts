/** The text value of a form field ("" when missing or when it is a file). */
// FormData.get returns `FormDataEntryValue | null` (a string or a File); narrowing with
// typeof keeps the rest of the code working with a plain string.
export function textField(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}
