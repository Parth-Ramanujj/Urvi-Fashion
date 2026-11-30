// Runs once per server process before it takes requests: connect to MySQL, create tables, load the store.
export async function register() {
  // if-block (not early return) so Next drops the pg import from the Edge bundle
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { initDb } = await import("./lib/db");
    try {
      await initDb();
      if (process.env.ADMIN_RESET_PASSWORD) {
        const [{ mutate }, { applyAdminReset }] = await Promise.all([import("./lib/db"), import("./lib/seed")]);
        const msg = await mutate((d) => applyAdminReset(d));
        if (msg) console.log(`[admin] ${msg}`);
      }
    } catch (e) {
      console.error("[db] startup failed — pages will show an error until the database is reachable and the server restarts:", e);
    }
  }
}
