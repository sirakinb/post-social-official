// CSV files people download and open in a spreadsheet or upload to another tool.
// Some of what goes in them was typed by strangers (a commenter's name or handle), so a cell
// that a spreadsheet would run as a formula is made plain text first.

// One cell. A value starting with =, +, -, @, a tab or a return gets a leading apostrophe,
// which spreadsheets read as "this is text". Commas, quotes and line breaks are quoted.
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// A whole file: the header row, then one line per row, with the line endings CSV asks for.
export function csv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
