import { hasStrongSessionSecret } from "@/lib/auth";
import { RELATIONS } from "@/lib/db-schema";
import { dbStatus } from "@/lib/db";
import { getBrand } from "@/lib/server-utils";

/** Everything the Database admin page shows, as plain JSON (web page + GET /api/app/admin/database). */
export async function databaseData() {
  const s = await dbStatus();
  if (s.mode === "file") return s;
  return {
    ...s,
    weakSecret: !hasStrongSessionSecret(),
    demoHints: !!getBrand().showDemoLogins,
    orphanTotal: s.orphans.reduce((n, o) => n + o.count, 0),
    drift: s.tables.filter((t) => t.memory !== undefined && t.memory !== t.rows).map((t) => t.name),
    relations: RELATIONS.map((r) => {
      const fk = s.foreignKeys.find((f) => f.child === r.table && f.col === r.column);
      const o = s.orphans.find((x) => x.table === r.table && x.column === r.column);
      return { label: r.label, table: r.table, column: r.column, ref: r.ref, fk: fk?.name ?? null, orphans: o?.count ?? 0, sample: o?.sample ?? [] };
    }),
  };
}
