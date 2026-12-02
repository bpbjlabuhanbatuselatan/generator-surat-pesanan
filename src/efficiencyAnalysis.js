export const normalizeProviderName = value => {
  const raw = String(value ?? '').normalize('NFKC').trim();
  const normalized = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  return normalized || raw.toLowerCase().replace(/\s+/g, ' ');
};

export const defaultEfficiencySettings = () => ({
  gap_threshold_percent: '5',
  suppliers: {}
});

export function mergeEfficiencySettings(value) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    gap_threshold_percent: String(source.gap_threshold_percent ?? '5'),
    suppliers: source.suppliers && typeof source.suppliers === 'object' ? source.suppliers : {}
  };
}

const cleanText = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const toNumber = value => {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : 0;
  const raw = String(value ?? '').trim();
  if (!raw) return 0;
  const normalized = raw.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
  const number = Number(normalized);
  return Number.isFinite(number) && number >= 0 ? number : 0;
};
const hasValue = value => value !== null && value !== undefined && String(value).trim() !== '';
const safeCount = value => Math.max(1, Math.round(toNumber(value) || 1));

export function analyzeProviderEfficiency({ goods = [], providers = [], settings = {} } = {}) {
  const config = mergeEfficiencySettings(settings);
  const threshold = Math.max(0, Math.min(100, toNumber(config.gap_threshold_percent)));
  const validGoods = goods.filter(item => String(item?.nama_barang ?? '').trim());
  const quotesByItem = validGoods.map((good, index) => providers
    .filter(provider => Number(provider.product_index ?? provider.reference_detail?.product_index ?? 0) === Number(good.product_index ?? index))
    .map(provider => {
      const detail = provider.reference_detail || provider;
      const price = toNumber(detail.harga_satuan);
      const quantity = toNumber(good.volume);
      const spec = cleanText(detail.kesesuaian || '');
      const productReview = cleanText(good.hasil_kategori || '');
      const providerReview = cleanText(detail.hasil_kategori_penyedia || '');
      const rejected = spec === 'tidak sesuai' || productReview === 'tidak_sesuai' || providerReview === 'tidak_sesuai';
      const eligible = price > 0 && quantity > 0 && spec === 'sesuai' && !rejected;
      const name = String(provider.nama_penyedia || '').trim();
      return {
        name, key: normalizeProviderName(name), price, quantity, subtotal: price * quantity,
        eligible, spec, rejected, providerReview, detail, productName: good.nama_barang
      };
    }));

  const groups = new Map();
  quotesByItem.flat().forEach(quote => {
    if (!quote.key) return;
    if (!groups.has(quote.key)) groups.set(quote.key, { key: quote.key, name: quote.name, quotes: [] });
    groups.get(quote.key).quotes.push(quote);
  });

  const getLogistics = key => {
    const value = config.suppliers?.[key] || {};
    const shippingKnown = hasValue(value.shipping_cost);
    const daysKnown = hasValue(value.delivery_days);
    return {
      shippingCost: shippingKnown ? toNumber(value.shipping_cost) : null,
      shippingKnown,
      shipments: safeCount(value.shipment_count),
      deliveryDays: daysKnown ? toNumber(value.delivery_days) : null,
      daysKnown,
      note: String(value.operation_note || '').trim()
    };
  };

  const supplierRows = [...groups.values()].map(group => {
    const picks = validGoods.map((good, index) => quotesByItem[index]
      .filter(quote => quote.key === group.key && quote.eligible)
      .sort((a, b) => a.price - b.price)[0] || null);
    const covered = picks.filter(Boolean).length;
    const subtotal = picks.reduce((sum, quote) => sum + (quote?.subtotal || 0), 0);
    const logistics = getLogistics(group.key);
    return {
      key: group.key, name: group.name, picks, covered, totalGoods: validGoods.length,
      coveragePercent: validGoods.length ? Math.round(covered / validGoods.length * 100) : 0,
      complete: validGoods.length > 0 && covered === validGoods.length,
      productSubtotal: subtotal, ...logistics,
      landedTotal: logistics.shippingKnown ? subtotal + logistics.shippingCost : null
    };
  }).sort((a, b) => b.covered - a.covered || (a.landedTotal ?? a.productSubtotal) - (b.landedTotal ?? b.productSubtotal));

  const singleOptions = supplierRows.filter(row => row.complete).map(row => ({
    ...row,
    transactions: 1,
    shipmentsTotal: row.shipments,
    deliveryDaysMax: row.daysKnown ? row.deliveryDays : null
  })).sort((a, b) => {
    if (a.landedTotal !== null && b.landedTotal !== null) return a.landedTotal - b.landedTotal;
    if (a.shippingKnown !== b.shippingKnown) return a.shippingKnown ? -1 : 1;
    return a.productSubtotal - b.productSubtotal;
  });

  const cheapestPerItem = validGoods.map((good, index) => {
    const eligible = quotesByItem[index].filter(quote => quote.eligible).sort((a, b) => a.price - b.price);
    return eligible[0] || null;
  });
  const mixedComplete = validGoods.length > 0 && cheapestPerItem.every(Boolean);
  const mixedKeys = mixedComplete ? [...new Set(cheapestPerItem.map(quote => quote.key))] : [];
  const mixedSuppliers = mixedKeys.map(key => supplierRows.find(row => row.key === key)).filter(Boolean);
  const mixedProductSubtotal = mixedComplete ? cheapestPerItem.reduce((sum, quote) => sum + quote.subtotal, 0) : null;
  const mixedShippingKnown = mixedComplete && mixedSuppliers.length > 0 && mixedSuppliers.every(row => row.shippingKnown);
  const mixedShippingCost = mixedShippingKnown ? mixedSuppliers.reduce((sum, row) => sum + row.shippingCost, 0) : null;
  const mixedDaysKnown = mixedComplete && mixedSuppliers.length > 0 && mixedSuppliers.every(row => row.daysKnown);
  const mixedDeliveryDays = mixedDaysKnown ? Math.max(...mixedSuppliers.map(row => row.deliveryDays)) : null;
  const mixed = {
    complete: mixedComplete, picks: cheapestPerItem, suppliers: mixedSuppliers,
    supplierCount: mixedKeys.length, productSubtotal: mixedProductSubtotal,
    shippingKnown: mixedShippingKnown, shippingCost: mixedShippingCost,
    landedTotal: mixedShippingKnown ? mixedProductSubtotal + mixedShippingCost : null,
    shipmentsTotal: mixedSuppliers.reduce((sum, row) => sum + row.shipments, 0),
    deliveryDaysMax: mixedDaysKnown ? mixedDeliveryDays : null,
    daysKnown: mixedDaysKnown
  };

  const bestSingle = singleOptions[0] || null;
  const allCompleteSupplierCostsKnown = singleOptions.length > 0 && singleOptions.every(option => option.shippingKnown);
  const comparisonReady = Boolean(bestSingle && mixed.complete && allCompleteSupplierCostsKnown && mixed.shippingKnown);
  const priceGapPercent = comparisonReady && mixed.landedTotal > 0
    ? ((bestSingle.landedTotal - mixed.landedTotal) / mixed.landedTotal) * 100
    : (comparisonReady && mixed.landedTotal === 0 ? (bestSingle.landedTotal === 0 ? 0 : null) : null);
  const deliveryNoSlower = Boolean(bestSingle && mixed.daysKnown && bestSingle.daysKnown
    ? bestSingle.deliveryDays <= mixed.deliveryDaysMax
    : true);
  const fewerOperations = Boolean(bestSingle && mixed.complete &&
    (mixed.supplierCount > 1 || mixed.shipmentsTotal > bestSingle.shipmentsTotal));
  let recommendation = {
    status: 'data-belum-lengkap',
    headline: 'Data belum cukup untuk menyimpulkan efisiensi total',
    text: 'Lengkapi harga, volume, kesesuaian spesifikasi, dan estimasi ongkir untuk penyedia yang dibandingkan. Kolom ongkir yang kosong tidak dianggap Rp0.',
    preferred: null
  };

  if (!validGoods.length || !mixed.complete) {
    recommendation = {
      status: 'cakupan-belum-lengkap',
      headline: 'Perbandingan menyeluruh belum dapat ditetapkan',
      text: 'Masih ada barang yang belum memiliki referensi harga dengan spesifikasi sesuai dan data yang cukup. Lengkapi referensi barang tersebut sebelum membandingkan total biaya paket.',
      preferred: null
    };
  } else if (!bestSingle) {
    recommendation = {
      status: 'tanpa-penyedia-lengkap',
      headline: 'Belum ada satu penyedia dengan referensi untuk seluruh barang',
      text: 'Alternatif harga terendah per barang tersedia melalui ' + mixed.supplierCount + ' penyedia. Tabel kombinasi tetap dapat digunakan, tetapi ongkir, jumlah pengiriman, dan waktu pemenuhan perlu diperiksa untuk setiap penyedia.',
      preferred: 'mixed'
    };
  } else if (!comparisonReady) {
    recommendation = {
      status: 'ongkir-belum-lengkap',
      headline: 'Subtotal barang tersedia, tetapi total biaya belum bisa dibandingkan',
      text: 'Estimasi ongkir belum lengkap untuk kandidat penyedia lengkap atau kombinasi harga terendah. Sistem tidak mengasumsikan ongkir kosong sebagai nol dan belum memberi rekomendasi final.',
      preferred: null
    };
  } else if (priceGapPercent !== null && priceGapPercent <= threshold && deliveryNoSlower && (priceGapPercent <= 0 || fewerOperations)) {
    const gapText = priceGapPercent > 0
      ? 'Total biaya kandidat penyedia lengkap lebih tinggi ' + priceGapPercent.toFixed(2).replace('.', ',') + '% dari kombinasi termurah, masih dalam ambang analisis internal ' + threshold.toFixed(2).replace('.', ',') + '%.'
      : 'Total biaya kandidat penyedia lengkap sama dengan atau lebih rendah daripada kombinasi termurah.';
    recommendation = {
      status: 'penyedia-lengkap-layak',
      headline: 'Penyedia lengkap layak dipertimbangkan dari sisi efisiensi pelaksanaan',
      text: gapText + ' Kandidat ini memiliki referensi harga yang sesuai untuk seluruh barang melalui satu penyedia, sehingga jumlah koordinasi dan pengiriman dapat lebih sederhana. ' +
        (bestSingle.daysKnown && mixed.daysKnown
          ? 'Estimasi waktu pemenuhan kandidat adalah ' + bestSingle.deliveryDays + ' hari, dibandingkan maksimum ' + mixed.deliveryDaysMax + ' hari pada kombinasi.'
          : 'Estimasi waktu kirim belum lengkap, sehingga aspek jadwal tetap perlu dikonfirmasi.') +
        ' Pertimbangkan pilihan ini setelah memeriksa kesesuaian, kewajaran harga, ketersediaan, dan bukti ongkir.',
      preferred: 'single'
    };
  } else if (bestSingle.landedTotal <= mixed.landedTotal && !deliveryNoSlower) {
    recommendation = {
      status: 'biaya-lebih-rendah-waktu-lebih-lama',
      headline: 'Biaya penyedia lengkap lebih rendah, tetapi estimasi pengiriman lebih lama',
      text: 'Kandidat penyedia lengkap memiliki estimasi total biaya yang lebih rendah, tetapi waktu kirimnya lebih lama dibandingkan kombinasi. Sistem menampilkan trade-off ini tanpa menetapkan satu pilihan otomatis; pertimbangkan kebutuhan waktu pemanfaatan barang dan kepastian jadwal.',
      preferred: null
    };
  } else if (bestSingle.landedTotal <= mixed.landedTotal) {
    recommendation = {
      status: 'penyedia-lengkap-unggul-biaya',
      headline: 'Penyedia lengkap memiliki estimasi total biaya lebih rendah',
      text: 'Kandidat penyedia lengkap memiliki estimasi total barang dan ongkir lebih rendah daripada kombinasi termurah per barang, serta menyederhanakan jumlah penyedia. Periksa kembali dasar ongkir, jadwal, dan ketersediaan sebelum keputusan ditetapkan.',
      preferred: 'single'
    };
  } else {
    recommendation = {
      status: 'kombinasi-lebih-ekonomis',
      headline: 'Kombinasi beberapa penyedia lebih ekonomis berdasarkan data saat ini',
      text: 'Kombinasi harga terendah per barang memiliki estimasi total barang dan ongkir lebih rendah. Selisih biaya dan tambahan penyedia/pengiriman ditampilkan agar dapat dinilai secara proporsional. Pastikan jadwal dan koordinasi lintas penyedia dapat dilaksanakan.',
      preferred: 'mixed'
    };
  }

  return {
    goodsCount: validGoods.length,
    quoteCount: quotesByItem.reduce((sum, rows) => sum + rows.length, 0),
    supplierCount: supplierRows.length,
    completeSupplierCount: singleOptions.length,
    thresholdPercent: threshold,
    quotesByItem,
    suppliers: supplierRows,
    singleOptions,
    bestSingle,
    cheapestPerItem,
    mixed,
    comparisonReady,
    priceGapPercent,
    deliveryNoSlower,
    fewerOperations,
    recommendation
  };
}
