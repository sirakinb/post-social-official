import { describe, expect, it } from "vitest";
import { csv, csvCell } from "./csv";

describe("CSV files", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("Doe, Jay")).toBe('"Doe, Jay"');
    expect(csvCell('the "best"')).toBe('"the ""best"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(42)).toBe("42");
  });

  it("makes a cell a spreadsheet would run as a formula into plain text", () => {
    expect(csvCell('=HYPERLINK("https://evil.example","Click")')).toBe(`"'=HYPERLINK(""https://evil.example"",""Click"")"`);
    expect(csvCell("+1 555 0100")).toBe("'+1 555 0100");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("@handle")).toBe("'@handle");
    expect(csvCell("\tcmd")).toBe("'\tcmd");
    // An address or a name with one of those signs inside it is left alone.
    expect(csvCell("jay+ig@example.com")).toBe("jay+ig@example.com");
  });

  it("writes a header and rows with CRLF line endings", () => {
    expect(csv(["email", "name"], [["jay@example.com", "Doe, Jay"], ["ada@example.com", null]])).toBe('email,name\r\njay@example.com,"Doe, Jay"\r\nada@example.com,\r\n');
    expect(csv(["email"], [])).toBe("email\r\n");
  });
});
