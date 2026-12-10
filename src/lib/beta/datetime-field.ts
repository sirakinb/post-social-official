// A moment as a date-and-time field shows it (the person's own time zone), and back to the
// moment it names.
export function toLocalField(iso: string | null | undefined) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export const fromLocalField = (value: string) => new Date(value).toISOString();
