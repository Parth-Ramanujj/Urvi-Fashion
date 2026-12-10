// Quote every cell; a leading = + - @ is neutralised so Excel never runs it as a formula.
const cell = (v: string | number) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;

export const toCsv = (head: string[], rows: (string | number)[][]) => [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");

/** A CSV download. The BOM makes Excel open Gujarati/Hindi text and ₹ correctly. */
export const csvResponse = (name: string, head: string[], rows: (string | number)[][]) =>
  new Response("﻿" + toCsv(head, rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
