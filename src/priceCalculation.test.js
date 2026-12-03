import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateItemHps, calculateHps, shouldRecalculateHps } from './priceCalculation.js';

test('only averages positive quotes explicitly marked suitable', () => {
  const item = { harga_satuan: '900', volume: '2' };
  const providers = [
    { product_index: 0, kesesuaian: 'Sesuai', harga_satuan: '1000' },
    { product_index: 0, kesesuaian: 'Sesuai', harga_satuan: '1200' },
    { product_index: 0, kesesuaian: 'Tidak Sesuai', harga_satuan: '100' },
    { product_index: 0, kesesuaian: 'Sesuai', harga_satuan: '0' },
    { product_index: 1, kesesuaian: 'Sesuai', harga_satuan: '500' }
  ];
  assert.deepEqual(calculateItemHps(item, providers, 0), {
    unitPrice: 1100, method: 'rata-rata_referensi_sesuai', sourceCount: 2, excludedCount: 2
  });
});

test('falls back to entered item price when no suitable quote exists', () => {
  const result = calculateItemHps(
    { harga_satuan: '1.250', volume: '3' },
    [{ product_index: 0, kesesuaian: 'Perlu Klarifikasi', harga_satuan: '800' }],
    0
  );
  assert.equal(result.unitPrice, 1250);
  assert.equal(result.method, 'harga_input_barang');
  assert.equal(result.sourceCount, 0);
  assert.equal(result.excludedCount, 1);
});

test('calculates total HPS using the same unit-price logic', () => {
  const result = calculateHps(
    [{ harga_satuan: '500', volume: '2' }, { harga_satuan: '100', volume: '3' }],
    [{ product_index: 0, kesesuaian: 'Sesuai', harga_satuan: '700' }]
  );
  assert.equal(result.total, 1700);
  assert.deepEqual(result.rows.map(row => row.subtotal), [1400, 300]);
});


test('recalculates only new documents and saved drafts', () => {
  assert.equal(shouldRecalculateHps({ isNew: true }), true);
  assert.equal(shouldRecalculateHps({ status: 'draft' }), true);
  assert.equal(shouldRecalculateHps({ status: 'arsip' }), false);
  assert.equal(shouldRecalculateHps({ status: 'selesai' }), false);
  assert.equal(shouldRecalculateHps({ status: 'siap_pdf' }), false);
});


test('draft fixture uses only suitable product references for Penggandaan', () => {
  const item = { harga_satuan: '383', volume: '3064' };
  const providers = [
    { product_index: 0, kesesuaian: 'Sesuai', harga_satuan: '300' },
    { product_index: 0, kesesuaian: 'Sesuai', harga_satuan: '350' },
    { product_index: 0, kesesuaian: 'Sesuai', hasil_kategori_penyedia: 'tidak_sesuai', harga_satuan: '500' }
  ];
  assert.deepEqual(calculateItemHps(item, providers, 0), {
    unitPrice: 325, method: 'rata-rata_referensi_sesuai', sourceCount: 2, excludedCount: 1
  });
});

test('PDF-shaped provider records exclude PPBJ-rejected reference but retain unchecked reference', () => {
  const item = { harga_satuan: 383, volume: '3064' };
  const providers = [
    { nama_penyedia: 'Bokar Tanjung', reference_detail: { product_index: 0, harga_satuan: 300, kesesuaian: 'Sesuai', hasil_kategori_penyedia: 'perlu_klarifikasi' } },
    { nama_penyedia: 'Halmahera Printing', reference_detail: { product_index: 0, harga_satuan: 350, kesesuaian: 'Sesuai', hasil_kategori_penyedia: 'sesuai' } },
    { nama_penyedia: 'Sajiwa Harsa Adikara', reference_detail: { product_index: 0, harga_satuan: 500, kesesuaian: 'Sesuai', hasil_kategori_penyedia: 'tidak_sesuai' } }
  ];
  assert.deepEqual(calculateItemHps(item, providers, 0), {
    unitPrice: 325, method: 'rata-rata_referensi_sesuai', sourceCount: 2, excludedCount: 1
  });
});
