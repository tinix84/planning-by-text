// Logged hours from a simple Excel sheet with the columns Date, Person, Work item and Hours (ADR 0018).
// The sheet becomes the same CSV that other timesheets use, so there is one import.
import type ExcelJS from "exceljs";
import type { Io } from "./assistant-cli.ts";
import { fmt, parsePoint } from "./dates.ts";
import { PERSON_COLUMNS, SHEET } from "./history.ts";
import { PATH } from "./parse.ts";

const HEADERS = { date: ["date"], person: ["person"], task: ["work item", "work path", "task"], hours: ["hours"] };
type Column = keyof typeof HEADERS;

/** What a cell shows: the result of a formula, the text of a link or of formatted text. */
function plain(value: ExcelJS.CellValue): string | number | Date | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number" || value instanceof Date) return value;
  if (typeof value === "object") {
    if ("result" in value) return plain(value.result as ExcelJS.CellValue);
    if ("richText" in value) return plain(value.richText.map((t) => t.text).join(""));
    if ("text" in value) return plain(value.text as ExcelJS.CellValue);
  }
  return String(value);
}

function isoDate(value: string | number | Date | undefined): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value ?? "").replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, (_, d, m, y) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`);
  if (!/^\d{4}-\d\d-\d\d$/.test(text)) throw new Error(`"${value ?? ""}" is not a date`);
  return fmt(parsePoint(text)[0]);
}

export async function sheetToCsv(data: Uint8Array, file: string): Promise<string> {
  const book = new (await import("exceljs")).default.Workbook(); // loaded only when needed
  try { await book.xlsx.load(data as unknown as ExcelJS.Buffer); } catch { throw new Error(`${file} is not a readable .xlsx file`); }
  const sheet = book.worksheets[0];
  const titles = new Map<string, number>();
  sheet?.getRow(1).eachCell((cell, i) => { const t = String(plain(cell.value) ?? "").toLowerCase(); if (!titles.has(t)) titles.set(t, i); });
  const at = {} as Record<Column, number>, absent: string[] = [];
  for (const [column, names] of Object.entries(HEADERS) as [Column, string[]][]) {
    const name = names.find((n) => titles.has(n));
    if (name) at[column] = titles.get(name)!; else absent.push(names[0]);
  }
  if (absent.length) throw new Error(`${file}: the first row of the first sheet has no column ${absent.join(", ")}. It needs Date, Person, Work item and Hours.`);

  const faults: string[] = [], total = new Map<string, { date: string; person: string; task: string; hours: number }>();
  sheet.eachRow((row, i) => {
    const cells = Object.fromEntries((Object.keys(at) as Column[]).map((c) => [c, plain(row.getCell(at[c]).value)])) as Record<Column, ReturnType<typeof plain>>;
    if (i === 1 || Object.values(cells).every((v) => v === undefined)) return;
    try {
      const date = isoDate(cells.date), person = String(cells.person ?? "").replace(/^@/, ""), task = String(cells.task ?? "").replace(/^\+/, "");
      if (!person || /[,\r\n]/.test(person)) throw new Error(person ? `the person "${person}" may not contain a comma` : "the person is missing");
      if (!PATH.test(task)) throw new Error(`"${task}" is not a work item such as ALPHA.setup`);
      const hours = typeof cells.hours === "string" && /^\d+([.,]\d+)?$/.test(cells.hours) ? +cells.hours.replace(",", ".") : cells.hours;
      if (typeof hours !== "number" || !(hours >= 0) || !Number.isFinite(hours)) throw new Error("the hours are not a number, such as 1.5");
      const key = `${SHEET}${date}:${person}:${task}`, seen = total.get(key);
      total.set(key, { date, person, task, hours: (seen?.hours ?? 0) + hours });
    } catch (e) { faults.push(`row ${i}: ${(e as Error).message}`); }
  });
  if (faults.length) throw new Error(`${file} was not imported.\n${faults.slice(0, 10).map((f) => `  - ${f}`).join("\n")}${faults.length > 10 ? `\n  - and ${faults.length - 10} more rows` : ""}`);
  if (!total.size) throw new Error(`${file} has no hours below its first row`);
  return [PERSON_COLUMNS, ...[...total].map(([key, x]) => [key, x.task, x.date, +x.hours.toFixed(6), x.person].join(","))].join("\n") + "\n";
}

/** The same Io, but reading `file` returns the sheet as CSV. */
export async function withSheet(io: Io, file: string, data: Uint8Array): Promise<Io> {
  const csv = await sheetToCsv(data, file);
  return { ...io, read: (p) => p === file ? csv : io.read(p) };
}
export const isSheet = (file?: string): file is string => !!file && /\.xlsx$/i.test(file);
