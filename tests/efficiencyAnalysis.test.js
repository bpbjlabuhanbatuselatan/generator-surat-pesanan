import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeProviderEfficiency,
  defaultEfficiencySettings,
  normalizeProviderName
} from '../src/efficiencyAnalysis.js';

const goods = [
  { nama_barang: 'Barang A', volume: 1, satuan: 'unit' },
  { nama_barang: 'Barang B', volume: 1, satuan: 'unit' }
];
const quote = (product_index, nama_penyedia, harga_satuan, extra = {}) => ({
  product_index, nama_penyedia, harga_satuan, kesesuaian: 'Sesuai',
  hasil_kategori_penyedia: 'sesuai', ...extra
});
const settings = suppliers => ({
  ...defaultEfficiencySettings(),
  gap_threshold_percent: '5',
  suppliers
});

test('identitas penyedia dinormalisasi tetapi nama berbeda tetap terpisah', () => {
  assert.equal(normalizeProviderName('  HALMAHERA   PRINTING '), 'halmahera printing');
  assert.notEqual(normalizeProviderName('HALMAHERA PRINTING'), normalizeProviderName('BOKAR TANJUNG'));
});

test('penyedia lengkap dapat direkomendasikan bila selisih total dalam ambang dan operasional lebih sederhana', () => {
  const providers = [
    quote(0, 'HALMAHERA PRINTING', 100),
    quote(1, 'HALMAHERA PRINTING', 100),
    quote(0, 'PENYEDIA B', 95),
    quote(1, 'PENYEDIA C', 95)
  ];
  const input = settings({
    [normalizeProviderName('HALMAHERA PRINTING')]: { shipping_cost: '0', shipment_count: '1', delivery_days: '2' },
    [normalizeProviderName('PENYEDIA B')]: { shipping_cost: '5', shipment_count: '1', delivery_days: '2' },
    [normalizeProviderName('PENYEDIA C')]: { shipping_cost: '5', shipment_count: '1', delivery_days: '2' }
  });
  const result = analyzeProviderEfficiency({ goods, providers, settings: input });
  assert.equal(result.mixed.complete, true);
  assert.equal(result.mixed.supplierCount, 2);
  assert.equal(result.bestSingle.name, 'HALMAHERA PRINTING');
  assert.equal(result.bestSingle.landedTotal, 200);
  assert.equal(result.mixed.landedTotal, 200);
  assert.equal(result.recommendation.preferred, 'single');
});

test('kombinasi termurah dipilih bila biaya totalnya melampaui ambang selisih', () => {
  const providers = [
    quote(0, 'HALMAHERA PRINTING', 100),
    quote(1, 'HALMAHERA PRINTING', 100),
    quote(0, 'PENYEDIA B', 95),
    quote(1, 'PENYEDIA C', 95)
  ];
  const input = settings({
    [normalizeProviderName('HALMAHERA PRINTING')]: { shipping_cost: '30', shipment_count: '1', delivery_days: '2' },
    [normalizeProviderName('PENYEDIA B')]: { shipping_cost: '5', shipment_count: '1', delivery_days: '2' },
    [normalizeProviderName('PENYEDIA C')]: { shipping_cost: '5', shipment_count: '1', delivery_days: '2' }
  });
  const result = analyzeProviderEfficiency({ goods, providers, settings: input });
  assert.equal(result.recommendation.preferred, 'mixed');
  assert.equal(result.mixed.landedTotal, 200);
  assert.equal(result.bestSingle.landedTotal, 230);
});

test('ongkir kosong tidak pernah dianggap nol dan menahan rekomendasi final', () => {
  const providers = [
    quote(0, 'HALMAHERA PRINTING', 100),
    quote(1, 'HALMAHERA PRINTING', 100),
    quote(0, 'PENYEDIA B', 95),
    quote(1, 'PENYEDIA C', 95)
  ];
  const result = analyzeProviderEfficiency({
    goods, providers,
    settings: settings({
      [normalizeProviderName('HALMAHERA PRINTING')]: { shipping_cost: '', shipment_count: '1', delivery_days: '' },
      [normalizeProviderName('PENYEDIA B')]: { shipping_cost: '5', shipment_count: '1', delivery_days: '2' },
      [normalizeProviderName('PENYEDIA C')]: { shipping_cost: '5', shipment_count: '1', delivery_days: '2' }
    })
  });
  assert.equal(result.bestSingle.shippingKnown, false);
  assert.equal(result.comparisonReady, false);
  assert.equal(result.recommendation.status, 'ongkir-belum-lengkap');
});

test('referensi tidak sesuai spesifikasi tidak ikut dalam kombinasi harga', () => {
  const providers = [
    quote(0, 'PENYEDIA SALAH', 1, { kesesuaian: 'Tidak sesuai' }),
    quote(0, 'HALMAHERA PRINTING', 100),
    quote(1, 'HALMAHERA PRINTING', 100)
  ];
  const result = analyzeProviderEfficiency({
    goods, providers,
    settings: settings({
      [normalizeProviderName('HALMAHERA PRINTING')]: { shipping_cost: '0', shipment_count: '1', delivery_days: '2' }
    })
  });
  assert.equal(result.cheapestPerItem[0].name, 'HALMAHERA PRINTING');
  assert.equal(result.bestSingle.complete, true);
});

test('perbedaan waktu kirim ditampilkan sebagai trade-off meski biaya penyedia lengkap lebih rendah', () => {
  const providers = [
    quote(0, 'HALMAHERA PRINTING', 100),
    quote(1, 'HALMAHERA PRINTING', 100),
    quote(0, 'PENYEDIA B', 95),
    quote(1, 'PENYEDIA C', 95)
  ];
  const result = analyzeProviderEfficiency({
    goods, providers,
    settings: settings({
      [normalizeProviderName('HALMAHERA PRINTING')]: { shipping_cost: '0', shipment_count: '1', delivery_days: '5' },
      [normalizeProviderName('PENYEDIA B')]: { shipping_cost: '10', shipment_count: '1', delivery_days: '2' },
      [normalizeProviderName('PENYEDIA C')]: { shipping_cost: '10', shipment_count: '1', delivery_days: '2' }
    })
  });
  assert.equal(result.bestSingle.landedTotal, 200);
  assert.equal(result.mixed.landedTotal, 210);
  assert.equal(result.recommendation.status, 'biaya-lebih-rendah-waktu-lebih-lama');
  assert.equal(result.recommendation.preferred, null);
});
