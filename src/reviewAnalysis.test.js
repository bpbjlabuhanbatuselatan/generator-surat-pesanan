import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPriceReviewSummary } from './reviewAnalysis.js';

test('uses only price references marked specification-suitable and not rejected', () => {
  const result = buildPriceReviewSummary(
    { harga_satuan: 999, spesifikasi: 'Bahan dan ukuran sesuai kebutuhan', hasil_kategori: 'sesuai' },
    [
      { product_index: 0, nama_penyedia: 'A', harga_satuan: 300, kesesuaian: 'Sesuai', hasil_kategori_penyedia: 'belum_diperiksa' },
      { product_index: 0, nama_penyedia: 'B', harga_satuan: 350, kesesuaian: 'Sesuai', hasil_kategori_penyedia: 'sesuai' },
      { product_index: 0, nama_penyedia: 'C', harga_satuan: 500, kesesuaian: 'Sesuai', hasil_kategori_penyedia: 'tidak_sesuai' },
      { product_index: 0, nama_penyedia: 'D', harga_satuan: 100, kesesuaian: 'Tidak Sesuai' }
    ],
    0
  );
  assert.equal(result.unitPrice, 325);
  assert.equal(result.eligibleCount, 2);
  assert.equal(result.excludedCount, 2);
  assert.equal(result.minPrice, 300);
  assert.equal(result.maxPrice, 350);
  assert.match(result.rationale, /tidak otomatis menyatakan harga wajar/i);
});

test('does not claim price reasonableness when references are missing or unusable', () => {
  const noRefs = buildPriceReviewSummary({ spesifikasi: 'ABC' }, [], 0);
  assert.equal(noRefs.eligibleCount, 0);
  assert.match(noRefs.rationale, /belum dapat dinilai/i);

  const unusable = buildPriceReviewSummary(
    { spesifikasi: 'ABC' },
    [{ product_index: 0, nama_penyedia: 'X', harga_satuan: 0, kesesuaian: 'Sesuai' }],
    0
  );
  assert.equal(unusable.eligibleCount, 0);
  assert.match(unusable.rationale, /belum memiliki harga/i);
});

test('requires product specifications before generating a comparative rationale', () => {
  const result = buildPriceReviewSummary(
    { spesifikasi: '' },
    [{ product_index: 0, nama_penyedia: 'A', harga_satuan: 100, kesesuaian: 'Sesuai' }],
    0
  );
  assert.equal(result.eligibleCount, 1);
  assert.match(result.rationale, /spesifikasi kebutuhan.*belum diisi/i);
});
