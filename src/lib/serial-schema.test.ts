import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('serial records preserve aggregate stock and reject duplicates and invalid units', async () => {
  const db = new PGlite();
  try {
    await db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, stock_qty INTEGER); INSERT INTO products VALUES (\'test-product\', 3)');
    await db.exec(await readFile(new URL('../../migrations/011_serialized_inventory.sql', import.meta.url), 'utf8'));
    const insert = (id: string, serial: string, product = 'test-product', status = 'available') => db.query(
      'INSERT INTO inventory_units (id, product_id, serial_number, status, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$5)',
      [id, product, serial, status, new Date().toISOString()],
    );
    await insert('one', ' SN-001 ');
    await assert.rejects(insert('two', 'sn-001'), /unique/i);
    await assert.rejects(insert('empty', '  '), /check/i);
    await assert.rejects(insert('orphan', 'SN-002', 'missing'), /foreign key/i);
    await assert.rejects(insert('invalid', 'SN-003', 'test-product', 'unknown'), /check/i);
    await assert.rejects(db.query("DELETE FROM products WHERE id = 'test-product'"), /foreign key/i);
    assert.equal((await db.query<{ stock_qty: number }>('SELECT stock_qty FROM products')).rows[0].stock_qty, 3);
    const rls = await db.query<{ relrowsecurity: boolean }>("SELECT relrowsecurity FROM pg_class WHERE relname IN ('inventory_units', 'inventory_unit_events')");
    assert.equal(rls.rows.length, 2);
    assert.ok(rls.rows.every(row => row.relrowsecurity));
  } finally {
    await db.close();
  }
});
