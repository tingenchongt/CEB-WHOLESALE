import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogImageUrl } from './catalog-assets.ts';

test('cloud image mapping preserves portable paths and keeps private uploads separate', () => {
  const before = process.env.CATALOG_ASSET_BASE_URL;
  try {
    delete process.env.CATALOG_ASSET_BASE_URL;
    assert.equal(catalogImageUrl('/images/catalog/a.jpg'), '/images/catalog/a.jpg');
    process.env.CATALOG_ASSET_BASE_URL = 'https://example.supabase.co/storage/v1/object/public/product-photos';
    assert.equal(catalogImageUrl('/images/catalog/a.jpg'), 'https://example.supabase.co/storage/v1/object/public/product-photos/images/catalog/a.jpg');
    assert.equal(catalogImageUrl('/product-images/private.jpg'), '/product-images/private.jpg');
    process.env.CATALOG_ASSET_BASE_URL = 'http://example.com';
    assert.throws(() => catalogImageUrl('/images/catalog/a.jpg'), /HTTPS/);
  } finally {
    if (before === undefined) delete process.env.CATALOG_ASSET_BASE_URL;
    else process.env.CATALOG_ASSET_BASE_URL = before;
  }
});
