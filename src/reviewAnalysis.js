import { calculateItemHps } from './priceCalculation.js';

const amount = value => {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : 0;
  const raw = String(value ?? '').trim();
  if (!raw) return 0;
  const parsed = Number(raw.replace(/[^\\d,-]/g, '').replace(/\\./g, '').replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};
const text = value => String(value ?? '').trim();
const status = value => text(value).toLowerCase().replace(/\\s+/g, '_');

/**
 * Builds a traceable, non-conclusive price-review summary for one product.
 * "Sesuai" refers only to the recorded specification comparison; it does not
 * independently certify market reasonableness or replace PPBJ verification.
 */
export function buildPriceReviewSummary(item = {}, providers = [], productIndex = 0) {
  const references = providers
    .filter(provider => Number(provider.product_index ?? provider.reference_detail?.product_index ?? 0) === Number(productIndex))
    .map(provider => {
      const detail = provider.reference_detail || provider;
      const price = amount(detail.harga_satuan);
      const suitability = text(detail.kesesuaian);
      const providerStatus = status(detail.hasil_kategori_penyedia ?? provider.hasil_kategori_penyedia);
      const productStatus = status(item.hasil_kategori ?? item.status_kesesuaian);
      const rejected = ['tidak_sesuai', 'ditolak', 'tidak_layak'].includes(productStatus)
        || ['tidak_sesuai', 'ditolak', 'tidak_layak'].includes(providerStatus);
      const comparable = suitability.toLowerCase() === 'sesuai' && price > 0 && !rejected;
      let exclusionReason = '';
      if (!price) exclusionReason = 'Harga belum diisi atau tidak valid';
      else if (rejected) exclusionReason = 'Ditandai tidak sesuai/ditolak pada pemeriksaan';
      else if (suitability.toLowerCase() !== 'sesuai') exclusionReason = 'Kesetaraan spesifikasi belum dinyatakan sesuai';
      return {
        name: text(provider.nama_penyedia) || 'Penyedia belum diisi',
        price,
        suitability: suitability || 'Belum diisi',
        providerStatus: providerStatus || 'belum_diperiksa',
        source: text(detail.link_produk),
        comparable,
        exclusionReason
      };
    });
  const hps = calculateItemHps(item, providers, productIndex);
  const eligible = references.filter(reference => reference.comparable);
  const prices = eligible.map(reference => reference.price).sort((a, b) => a - b);
  const min = prices.length ? prices[0] : null;
  const max = prices.length ? prices[prices.length - 1] : null;
  const spread = min && max ? max - min : 0;
  const hasProductSpec = Boolean(text(item.spesifikasi));
  let rationale;
  if (!references.length) {
    rationale = 'Belum terdapat referensi penyedia untuk produk ini. Kewajaran harga belum dapat dinilai dari data pembanding.';
  } else if (!eligible.length) {
    rationale = 'Referensi yang tercatat belum memiliki harga dan kesetaraan spesifikasi yang dapat digunakan secara bersamaan. Lengkapi atau verifikasi bukti pembanding sebelum menarik kesimpulan kewajaran harga.';
  } else if (!hasProductSpec) {
    rationale = 'Terdapat referensi berharga yang ditandai sesuai, tetapi spesifikasi kebutuhan pada data produk belum diisi. Kesetaraan pembanding belum dapat ditelusuri secara memadai.';
  } else {
    rationale = eligible.length + ' dari ' + references.length + ' referensi dapat digunakan sebagai pembanding berdasarkan harga positif dan penandaan kesesuaian spesifikasi. Rentang harga pembanding yang dapat digunakan adalah Rp' + min.toLocaleString('id-ID') + ' sampai Rp' + max.toLocaleString('id-ID') + '. Data ini menjadi dasar analisis; tidak otomatis menyatakan harga wajar karena mutu, kondisi penawaran, ongkir, ketersediaan, waktu pemenuhan, dan bukti sumber tetap perlu diverifikasi oleh PPBJ.';
  }
  return {
    references,
    eligibleCount: eligible.length,
    totalCount: references.length,
    excludedCount: references.length - eligible.length,
    minPrice: min,
    maxPrice: max,
    spread,
    unitPrice: hps.unitPrice,
    calculationMethod: hps.method,
    sourceCount: hps.sourceCount,
    rationale
  };
}
