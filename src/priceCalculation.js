const digits = value => {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : 0;
  const raw = String(value ?? '').trim();
  if (!raw) return 0;
  const parsed = Number(raw.replace(/[^\\d,-]/g, '').replace(/\\./g, '').replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const normalized = value => String(value ?? '').trim().toLowerCase()
  .normalize('NFKC').replace(/\\s+/g, ' ');

const isExplicitlyRejected = value => ['tidak sesuai', 'tidak_sesuai', 'ditolak', 'tidak layak']
  .includes(normalized(value));

/**
 * Calculates a product's HPS unit-price reference from provider quotes.
 * Only explicitly suitable, positive-price quotes are included.
 * If no quote qualifies, the entered product price is retained as a fallback
 * and the returned method makes that fallback visible to the caller.
 */
export function calculateItemHps(item, providers = [], productIndex = 0) {
  const candidates = providers.filter(provider =>
    Number(provider.product_index ?? provider.reference_detail?.product_index ?? 0) === Number(productIndex)
  );

  const eligible = candidates.map(provider => {
    const detail = provider.reference_detail || provider;
    const price = digits(detail.harga_satuan);
    const suitability = detail.kesesuaian ?? provider.kesesuaian;
    const productStatus = item?.hasil_kategori ?? item?.status_kesesuaian;
    const providerCategoryStatus = detail.hasil_kategori_penyedia ?? provider.hasil_kategori_penyedia;
    const suitable = normalized(suitability) === 'sesuai'
      && !isExplicitlyRejected(productStatus)
      && !isExplicitlyRejected(providerCategoryStatus);
    return { provider, price, suitable };
  }).filter(row => row.price > 0 && row.suitable);

  if (eligible.length) {
    const total = eligible.reduce((sum, row) => sum + row.price, 0);
    return {
      unitPrice: Math.round(total / eligible.length),
      method: 'rata-rata_referensi_sesuai',
      sourceCount: eligible.length,
      excludedCount: candidates.length - eligible.length
    };
  }

  return {
    unitPrice: digits(item?.harga_satuan),
    method: 'harga_input_barang',
    sourceCount: 0,
    excludedCount: candidates.length
  };
}

export function calculateHps(items = [], providers = []) {
  const rows = items.map((item, index) => {
    const result = calculateItemHps(item, providers, index);
    const quantity = digits(item?.volume);
    return { ...result, productIndex: index, quantity, subtotal: result.unitPrice * quantity };
  });
  return {
    rows,
    total: rows.reduce((sum, row) => sum + row.subtotal, 0)
  };
}
/** Existing non-draft documents retain their saved HPS; only new and draft documents recalculate. */
export function shouldRecalculateHps({ status, isNew = false } = {}) {
  return isNew === true || status === 'draft';
}
