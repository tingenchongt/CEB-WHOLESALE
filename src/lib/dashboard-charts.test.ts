import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const directory = await mkdtemp(path.join(tmpdir(), "ceb-dashboard-"));
process.env.PGLITE_DIR = directory;
process.env.DATABASE_URL = "";
process.env.ADMIN_EMAIL = "admin@cebwholesale.test";
process.env.ADMIN_PASSWORD = "dashboard-test-password";

const { sql } = await import("./db.ts");
const { dashboardCharts } = await import("./dashboard-charts.ts");

describe("dashboard charts", () => {
  before(async () => {
    await sql("SELECT 1");
  });

  after(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("returns aligned catalog, quote, and serial series from live counts", async () => {
    const charts = await dashboardCharts();
    const products = await sql<{ count: number | string }>("SELECT COUNT(*) AS count FROM products");
    const visible = charts.visibility.find((row) => row.id === "visible")?.value ?? 0;
    const archived = charts.visibility.find((row) => row.id === "archived")?.value ?? 0;
    assert.equal(visible + archived, Number(products[0]?.count ?? 0));
    assert.equal(charts.confirmation.reduce((sum, row) => sum + row.value, 0), Number(products[0]?.count ?? 0));
    assert.deepEqual(charts.quotes.map((row) => row.id), ["new", "reviewing", "quoted", "closed"]);
    assert.equal(charts.serials.length, 7);
    assert.ok(charts.brands.length > 0);
    assert.ok(charts.brands.every((row, index) => index === 0 || row.value <= charts.brands[index - 1]!.value));
    assert.ok(charts.categories.every((row) => row.value > 0));
  });
});
