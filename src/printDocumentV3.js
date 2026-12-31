import { analyzeProviderEfficiency, mergeEfficiencySettings } from './efficiencyAnalysis.js';
import { calculateItemHps } from './priceCalculation.js';
import { buildPriceReviewSummary } from './reviewAnalysis.js';
// Native browser print pipeline: preserve the original HTML/CSS layout and let
// the browser's print compositor paginate it. No canvas slicing, PDF re-encoding,
// Drive upload, or intermediate PDF files are involved.
async function renderDocumentPdf(win, sourceHtml) {
  if (!win || win.closed) throw new Error('Tab cetak sudah tertutup.');
  if (typeof sourceHtml !== 'string' || !sourceHtml.trim()) {
    throw new Error('Isi dokumen untuk dicetak kosong.');
  }

  const doc = win.document;
  // Fit each product review worksheet slightly inside the printable A4 area.
  // Scope this adjustment only to the review worksheet so Surat Pesanan and
  // other document layouts retain their existing print scale.
  const printHtml = sourceHtml.includes('premium-work-page')
    ? sourceHtml.replace('</head>', '<style>@media print{.premium-work-page{zoom:.96!important;}}</style></head>')
    : sourceHtml;
  win.document.open();
  win.document.write(printHtml);
  win.document.close();

  // document.write() replaces the initial about:blank document. On mobile
  // Chrome the new document can become interactive/complete without firing
  // a fresh Window "load" event for listeners attached to the old blank tab.
  // Observe the new Document's own readyState instead of waiting on Window.load.
  if (doc.readyState !== 'complete') {
    await Promise.race([
      new Promise(resolve => {
        const onReady = () => {
          if (doc.readyState === 'complete') {
            doc.removeEventListener('readystatechange', onReady);
            resolve();
          }
        };
        doc.addEventListener('readystatechange', onReady);
        onReady();
      }),
      new Promise((_, reject) => win.setTimeout(
        () => reject(new Error('Dokumen belum selesai dibaca browser.')),
        45000
      ))
    ]);
  }
  if (doc.fonts?.ready) {
    await Promise.race([
      doc.fonts.ready,
      new Promise((_, reject) => win.setTimeout(
        () => reject(new Error('Font dokumen belum selesai dimuat.')),
        30000
      ))
    ]);
  }

  if (win.__pdfAttachmentReady) {
    await Promise.race([
      win.__pdfAttachmentReady,
      new Promise((_, reject) => win.setTimeout(
        () => reject(new Error('Lampiran dokumen terlalu lama diproses.')),
        60000
      ))
    ]);
  }

  const images = Array.from(doc.images || []);
  // A broken/blocked image can already be complete with naturalWidth === 0.
  // Attaching load/error listeners after that event has fired would wait forever
  // on mobile Chrome and leave Android's PDF preview stuck at "Preparing preview".
  // Only wait for images that are genuinely still loading; failed images must
  // never block printing.
  await Promise.race([
    Promise.all(images.map(async image => {
      if (image.complete) return;
      if (typeof image.decode === 'function') {
        try { await image.decode(); } catch { /* failed image: continue printing */ }
        if (image.complete) return;
      }
      await new Promise(resolve => {
        if (image.complete) return resolve();
        const finish = () => {
          image.removeEventListener('load', finish);
          image.removeEventListener('error', finish);
          resolve();
        };
        image.addEventListener('load', finish, { once: true });
        image.addEventListener('error', finish, { once: true });
        // Close the race if the image completed between the first check and
        // listener registration.
        if (image.complete) finish();
      });
    })),
    new Promise(resolve => win.setTimeout(resolve, 12000))
  ]);

  // Allow layout, image sizing and print styles to settle before opening
  // the browser's native print preview.
  await new Promise(resolve => win.requestAnimationFrame(
    () => win.requestAnimationFrame(resolve)
  ));
  if (win.closed) throw new Error('Tab cetak ditutup sebelum pratinjau dibuka.');

  win.focus();
  if (typeof win.print !== 'function') {
    throw new Error('Browser ini tidak mendukung dialog cetak. Buka dokumen melalui Chrome.');
  }
  win.print();
  return true;
}
// Trigger build after final print stylesheet quote fix.
// Trigger final premium print build.
// Build trigger: premium worksheet stylesheet syntax corrected.
// Premium compact A4 product review worksheet layout; one worksheet per product.
// Review PDF print layout: product/provider summary is composed in two columns.

import opdStampFallback from './assets/dinas-perpustakaan-stamp.svg';
async function makeStampTransparent(url){
  if(!url)return '';
  try{
    const response=await fetch(url,{mode:'cors',cache:'no-store'});
    if(!response.ok)throw new Error('Gagal membaca gambar stempel');
    const bitmap=await createImageBitmap(await response.blob());
    const canvas=document.createElement('canvas');
    canvas.width=bitmap.width;canvas.height=bitmap.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(bitmap,0,0);bitmap.close?.();
    const image=ctx.getImageData(0,0,canvas.width,canvas.height);
    const px=image.data;
    for(let i=0;i<px.length;i+=4){
      if(px[i+3]===0)continue;
      const max=Math.max(px[i],px[i+1],px[i+2]);
      const min=Math.min(px[i],px[i+1],px[i+2]);
      const chroma=max-min;
      const light=(px[i]+px[i+1]+px[i+2])/3;
      if(chroma<34&&light>72)px[i+3]=0;
      else if(chroma<52&&light>112)px[i+3]=Math.round(px[i+3]*Math.max(0,Math.min(1,(chroma-34)/18)));
    }
    ctx.putImageData(image,0,0);
    let minX=canvas.width,minY=canvas.height,maxX=-1,maxY=-1;
    for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){const alpha=px[(y*canvas.width+x)*4+3];if(alpha>12){if(x<minX)minX=x;if(y<minY)minY=y;if(x>maxX)maxX=x;if(y>maxY)maxY=y;}}
    if(maxX>=minX&&maxY>=minY){
      const pad=Math.max(2,Math.round(Math.max(maxX-minX+1,maxY-minY+1)*.025));
      const sx=Math.max(0,minX-pad),sy=Math.max(0,minY-pad),sw=Math.min(canvas.width-sx,maxX-minX+1+pad*2),sh=Math.min(canvas.height-sy,maxY-minY+1+pad*2);
      const cropped=document.createElement('canvas');cropped.width=sw;cropped.height=sh;
      cropped.getContext('2d').drawImage(canvas,sx,sy,sw,sh,0,0,sw,sh);
      return cropped.toDataURL('image/png');
    }
    return canvas.toDataURL('image/png');
  }catch(error){console.warn('Stempel tetap memakai gambar asli:',error);return url;}
}
export async function buildProcurementHtml(db, id) {
  const [s, items, providers, refs, docs, officials, review] = await Promise.all([
    db.from('surat').select('*').eq('id', id).single(),
    db.from('detail_barang').select('*').eq('surat_id', id).order('nomor_urut'),
    db.from('penyedia').select('*').eq('surat_id', id).order('created_at'),
    db.from('referensi_harga').select('*').eq('surat_id', id).order('created_at'),
    db.from('dokumen_pendukung').select('*').eq('surat_id', id).order('nomor_urut'),
    db.from('surat_pejabat').select('*').eq('surat_id', id).order('created_at'),
    db.from('reviu').select('*').eq('surat_id', id).order('created_at',{ascending:false}).limit(1).maybeSingle()
  ]);
  const error = [s, items, providers, refs, docs, officials, review].find(x => x.error);
  if (error) throw error.error;
  const d = s.data, goods = (items.data || []).filter(x=>String(x.nama_barang||'').trim()), vendors = providers.data || [], prices = refs.data || [], files = (docs.data || []).filter((x,i,a)=>{const key=y=>String(y.kategori||'').trim().toLowerCase()+'|'+String(y.nama_file||'').trim().toLowerCase()+'|'+String(y.ukuran_bytes??'');return a.findIndex(y=>key(y)===key(x))===i}).filter(x=>!String(x.kategori||'').startsWith('Bukti Reviu - ')&&!String(x.kategori||'').startsWith('Review - ')), signers = officials.data || [];
  let letterheadUrl='',stampUrl='';
  if(d.opd_id){
    const {data:opd,error:opdError}=await db.from('opd').select('kop_surat_path,stempel_path').eq('id',d.opd_id).maybeSingle();
    if(opdError) throw opdError;
    if(opd?.kop_surat_path){const signed=await db.storage.from('kop-surat').createSignedUrl(opd.kop_surat_path,300);letterheadUrl=signed.data?.signedUrl||'';}if(opd?.stempel_path){const signedStamp=await db.storage.from('tanda-tangan').createSignedUrl(opd.stempel_path,300);stampUrl=signedStamp.data?.signedUrl||'';}
  }
  if(!stampUrl&&String(d.nama_opd_snapshot||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim()==='DINAS PERPUSTAKAAN DAN ARSIP')stampUrl=opdStampFallback;
  if(stampUrl)stampUrl=await makeStampTransparent(stampUrl);
  for (const item of goods) {
    if (item.foto_produk_path) {
      const signed = await db.storage.from('foto-produk').createSignedUrl(item.foto_produk_path, 300);
      item.foto_signed_url = signed.data?.signedUrl || '';
    }
  }
  for (const vendor of vendors) { try { const detail=JSON.parse(vendor.keterangan||'{}'); vendor.reference_detail=detail; if(detail.foto_path){const signed=await db.storage.from('dokumen-pendukung').createSignedUrl(detail.foto_path,300);vendor.reference_photo_url=signed.data?.signedUrl||'';} } catch { vendor.reference_detail={}; } }
  // Referensi hanya boleh terhubung ke indeks barang yang benar-benar ada. Jangan memindahkan indeks rusak ke barang terakhir.
  const vendorProductIndex=v=>{const raw=v.reference_detail?.product_index;return Number.isInteger(raw)&&raw>=0&&raw<goods.length?raw:-1;};
  const validVendors=vendors.filter(v=>vendorProductIndex(v)>=0);
  // Draft boleh dihitung ulang saat PDF dibuat agar angka pada tabel utama,
  // lembar perbandingan, dan total HPS konsisten. Dokumen non-draft tetap
  // memakai nilai tersimpan tanpa perubahan.
  if(d.status==='draft'){
    goods.forEach((good,index)=>{
      good.harga_satuan=calculateItemHps(good,validVendors,index).unitPrice;
    });
  }
  for (const file of files) {
    if (file.storage_path) {
      const signed = await db.storage.from('dokumen-pendukung').createSignedUrl(file.storage_path, 300);
      file.signed_url = signed.data?.signedUrl || '';
    }
  }
  for (const signer of signers) {
    if (signer.tanda_tangan_path_snapshot) {
      const signed = await db.storage.from('tanda-tangan').createSignedUrl(signer.tanda_tangan_path_snapshot, 300);
      signer.signature_url = signed.data?.signedUrl || '';
    }
  }
  const signatureBlock = role => {
    const p = signers.find(x => x.peran === role);
    if (!p) return '<div class="signature-cell">'+esc(role)+'<div class="signature-space"></div><b>(................................)</b></div>';
    const signatureSrc=p.signature_url||defaultOfficialSignature(p);
    const stamped=role==='PPK'&&stampUrl;return '<div class="signature-cell"><div class="signature-role">'+esc(p.jabatan_snapshot || p.peran)+'</div><div class="signature-space'+(stamped?' ppk-stamped':'')+'">'+(signatureSrc?'<img class="signature-ink" src="'+signatureSrc+'" alt="Tanda tangan '+esc(p.nama_snapshot)+'">':'')+(stamped?'<img class="official-stamp" src="'+stampUrl+'" alt="Stempel OPD">':'')+'</div><b>'+esc(p.nama_snapshot)+'</b>'+(p.nip_snapshot?'<br>NIP. '+esc(p.nip_snapshot):'')+'</div>';
  };
  const esc = v => String(v ?? '—').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const rp = v => v == null || v === '' ? '—' : new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(v));
  const rows = goods.map((x,i) => '<tr><td>'+(i+1)+'</td><td>'+esc(x.nama_barang)+'</td><td>'+esc(x.spesifikasi)+(x.foto_signed_url?'<div class="product-photo-wrap"><img class="product-photo" src="'+x.foto_signed_url+'" alt="Foto '+esc(x.nama_barang)+'"></div>':'')+'</td><td>'+esc(x.volume)+'</td><td>'+esc(x.satuan)+'</td><td class="amount-cell">'+rp(x.pagu_dpa_rka)+'</td><td class="amount-cell">'+rp(x.harga_satuan)+'</td><td class="amount-cell">'+rp(Number(x.volume)*Number(x.harga_satuan))+'</td></tr>').join('');
  const similarProductSections=goods.map((g,i)=>{
    const similar=prices.filter(x=>x.detail_barang_id===g.id&&String(x.sumber_referensi||'').trim()==='Produk sejenis berdasarkan spesifikasi').map(x=>{const parts=String(x.nama_produk||'').split(' — ');return {merek:parts.shift()||'',spesifikasi:parts.join(' — '),harga:x.harga};}).filter(x=>[x.merek,x.spesifikasi,x.harga].some(v=>String(v??'').trim()));
    const excluded=/(\\b(atk|alat tulis kantor|pulpen|pena|pensil|kertas|map|ordner|amplop|spidol|stapler|isi staples|tinta isi ulang|konsumsi|makan|minum|makanan|minuman|snack|kudapan|air mineral|kopi|teh|gula|sembako)\\b)/i.test(String(g.nama_barang||''));
    if(!similar.length||excluded)return '';
    const rows=similar.map(x=>'<tr><td class="center">'+(i+1)+'</td><td>'+esc(g.nama_barang)+'</td><td>'+esc(x.merek||'—')+'</td><td>'+esc(x.spesifikasi||'—')+'</td><td class="amount-cell">'+rp(x.harga)+'</td></tr>').join('');
    return '<section class="similar-product-section"><h4>REKOMENDASI PRODUK PEMBANDING BERDASARKAN SPESIFIKASI</h4><p><b>Barang: '+esc(g.nama_barang)+'</b>. Produk berikut merupakan informasi produk sejenis/pembanding berdasarkan spesifikasi dan harga yang diinput, bukan penetapan penyedia maupun pemenang pengadaan.</p><table class="data-table similar-product-table"><colgroup><col style="width:6%"><col style="width:14%"><col style="width:25%"><col style="width:37%"><col style="width:18%"></colgroup><thead><tr><th>No.</th><th>Nama Barang</th><th>Produk Sejenis (Merek/Model)</th><th>Spesifikasi</th><th>Harga Satuan</th></tr></thead><tbody>'+rows+'</tbody></table></section>';
  }).join('');
  const recommendationSections=goods.map((g,i)=>{
    let meta={};
    try{if(String(g.keterangan||'').startsWith('__PBJ_META__:'))meta=JSON.parse(String(g.keterangan).slice(13));}catch{}
    const chosen=g.produk_rekomendasi||meta.rekomendasi_produk;
    if(!chosen||(!String(chosen.merek||'').trim()&&!String(chosen.spesifikasi||'').trim()))return '';
    const recommendedName=String(chosen.merek||'').trim()||String(chosen.spesifikasi||'').trim();
    return '<section class="recommendation-product-section"><h4>PERTIMBANGAN DAN REKOMENDASI PRODUK</h4><p>Berdasarkan kesesuaian spesifikasi teknis dan kewajaran harga, dengan memperhatikan prinsip efisien dan efektif serta ketentuan penggunaan Produk Dalam Negeri dan UMK, direkomendasikan produk <strong class="recommended-product-name">'+esc(recommendedName)+'</strong>.</p><p>Usulan produk tersebut selanjutnya menjadi bahan reviu Pejabat Pengadaan untuk memastikan kesesuaian spesifikasi, harga, dan ketentuan pengadaan barang/jasa sebelum proses pengadaan dilanjutkan.</p></section>';
  }).join('');
  const classifiedProviders=validVendors.filter(v=>['PDN','TKDN'].includes(v.reference_detail?.jenis_produk));
  const pdnSummaryHtml=classifiedProviders.length
    ?'<p>Produk dalam negeri berdasarkan referensi harga: '+classifiedProviders.length+' referensi penyedia teridentifikasi sebagai PDN/TKDN.</p><ul class="pdn-detail-list">'+classifiedProviders.map(v=>{const x=v.reference_detail||{};const pi=vendorProductIndex(v);if(x.jenis_produk==='PDN')return '<li><b>'+esc(goods[pi]?.nama_barang||'Produk')+' — '+esc(v.nama_penyedia)+'</b>: PDN.</li>';const hasTkdn=x.nilai_tkdn!==null&&x.nilai_tkdn!==undefined&&x.nilai_tkdn!=='';const hasBmp=x.nilai_bmp!==null&&x.nilai_bmp!==undefined&&x.nilai_bmp!=='';const total=(hasTkdn?Number(x.nilai_tkdn)||0:0)+(hasBmp?Number(x.nilai_bmp)||0:0);const details=[hasTkdn?'TKDN '+esc(x.nilai_tkdn)+'%':'',hasBmp?'BMP '+esc(x.nilai_bmp):'',hasTkdn||hasBmp?'TKDN + BMP '+total.toFixed(2).replace(/\.?0+$/,'')+'%':''].filter(Boolean);return '<li><b>'+esc(goods[pi]?.nama_barang||'Produk')+' — '+esc(v.nama_penyedia)+'</b>: TKDN'+(details.length?' ('+details.join('; ')+')':' (nilai belum diisi)')+'.</li>';}).join('')+'</ul>'
    :'<p>Produk dalam negeri berdasarkan referensi harga: Belum ada penyedia yang ditandai PDN atau TKDN.</p>';
  const providerGroups=goods.map((g,i)=>{
    const group=validVendors.filter(v=>vendorProductIndex(v)===i);
    if(!group.length)return '';
    const rows=group.map((v,j)=>{const rawLink=String(v.reference_detail?.link_produk||'').trim();let productUrl='';try{const parsed=new URL(rawLink);if(parsed.protocol==='http:'||parsed.protocol==='https:')productUrl=parsed.href;}catch{}const qrUrl=productUrl?'https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=4&data='+encodeURIComponent(productUrl):'';return '<tr><td>'+(j+1)+'</td><td>'+esc(g.nama_barang)+'</td><td>'+esc(v.nama_penyedia)+'</td><td>'+esc(v.reference_detail?.lokasi||'—')+'</td><td class="qr-cell">'+(qrUrl?'<img class="product-qr" src="'+qrUrl+'" alt="QR Code produk '+esc(v.nama_penyedia)+'">':'—')+'</td><td class="product-link-cell">'+(productUrl?'<a href="'+esc(productUrl)+'">'+esc(productUrl)+'</a>':'—')+'</td></tr>'}).join('');
    return '<div class="vendor-product-group"><h4>Produk '+(i+1)+' — '+esc(g.nama_barang)+'</h4><table class="data-table vendor-list-table"><colgroup><col style="width:5%"><col style="width:17%"><col style="width:18%"><col style="width:16%"><col style="width:10%"><col style="width:34%"></colgroup><thead><tr><th>No.</th><th>Nama Barang</th><th>Nama Penyedia</th><th>Lokasi</th><th>QR Code</th><th>Link Produk E-Katalog INAPROC</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
  }).join('');
  const providerSummaryRows=goods.map((g,i)=>{const group=validVendors.filter(v=>vendorProductIndex(v)===i);if(!group.length)return '';const rows=group.map((v,j)=>'<tr><td>'+(j+1)+'</td><td>'+esc(g.nama_barang)+'</td><td>'+esc(v.nama_penyedia)+'</td><td>'+rp(v.reference_detail?.harga_satuan)+'</td><td>'+esc(v.reference_detail?.lokasi||'—')+'</td><td>'+esc(v.reference_detail?.kesesuaian||'Belum diisi')+'</td><td>'+esc(v.reference_detail?.prioritas||'Belum diisi')+'</td></tr>').join('');return '<div class="provider-product-group"><h4>Produk '+(i+1)+' — '+esc(g.nama_barang)+'</h4><table class="data-table provider-summary-table"><colgroup><col style="width:4%"><col style="width:14%"><col style="width:20%"><col style="width:16%"><col style="width:14%"><col style="width:15%"><col style="width:17%"></colgroup><thead><tr><th>No.</th><th>Nama Barang</th><th>Nama Penyedia</th><th>Harga E-Katalog</th><th>Lokasi</th><th>Kesesuaian</th><th>Prioritas</th></tr></thead><tbody>'+rows+'</tbody></table></div>'}).join('');
 const priceCalculations=goods.map((g,i)=>{
   const refs=validVendors.filter(v=>vendorProductIndex(v)===i);
   // Samakan rumus HPS PDF dengan formulir. Referensi yang spesifikasinya
   // tidak sesuai atau hasil pemeriksaan PPBJ "Tidak Sesuai" dikeluarkan.
   // Status "Belum Diperiksa" tetap mengikuti kriteria kalkulasi yang disepakati.
   const calculation=calculateItemHps(g,refs,i);
   const vals=refs.map(v=>Number(v.reference_detail?.harga_satuan||0)).filter(n=>n>0);
   const unitHps=calculation.unitPrice;
   const quantity=Number(g.volume||0);
   return {refs,vals,unitHps,quantity,lineTotal:unitHps*quantity};
 });
 const totalHps=priceCalculations.reduce((sum,x)=>sum+x.lineTotal,0);
 const priceTable='<h3>D. Perbandingan Harga dan Perhitungan HPS</h3>'+goods.map((g,i)=>{const calc=priceCalculations[i];const rows=calc.refs.map((v,j)=>'<tr><td>'+(j+1)+'</td><td>'+esc(v.nama_penyedia)+'</td><td class="amount-cell">'+rp(v.reference_detail?.harga_satuan)+'</td><td>'+esc(v.reference_detail?.lokasi||'—')+'</td><td>'+esc(v.reference_detail?.kesesuaian||'—')+'</td><td>'+esc(v.reference_detail?.prioritas||'—')+'</td></tr>').join('');return '<div class="price-product-block"><h4>Produk '+(i+1)+' — '+esc(g.nama_barang)+'</h4><table class="data-table price-comparison"><thead><tr><th>No.</th><th>Nama Penyedia</th><th>Harga Hasil Survei E-Katalog</th><th>Lokasi</th><th>Kesesuaian</th><th>Prioritas</th></tr></thead><tbody>'+rows+'</tbody><tfoot><tr><th colspan="2">HPS Satuan Produk</th><th class="amount-cell">'+rp(calc.unitHps)+'</th><th colspan="3">Jumlah HPS ('+esc(g.volume)+' '+esc(g.satuan)+'): '+rp(calc.lineTotal)+'</th></tr></tfoot></table></div>'}).join('')+'<div class="total-hps-block"><table class="data-table total-hps-table"><tbody><tr><th>TOTAL HPS SELURUH PRODUK</th><th class="amount-cell">'+rp(totalHps)+'</th></tr></tbody></table></div>';
  const vendorEvidence=validVendors;
  const vendorPhotoPages=[];
  for(let i=0;i<vendorEvidence.length;i+=3){
    const pair=vendorEvidence.slice(i,i+3);
    const cards=pair.map((v,index)=>'<div class="vendor-evidence-item"><div class="vendor-evidence-info"><b>'+String.fromCharCode(65+i+index)+'. '+esc(goods[vendorProductIndex(v)]?.nama_barang||'Produk')+' — '+esc(v.nama_penyedia)+'</b><span>Harga satuan: '+rp(v.reference_detail?.harga_satuan)+'</span><span>Sumber: '+(v.reference_detail?.link_produk?'<a href="'+esc(v.reference_detail.link_produk)+'">Lihat produk INAPROC</a>':'—')+'</span></div><div class="vendor-evidence-image">'+(v.reference_photo_url?'<img src="'+esc(v.reference_photo_url)+'" alt="Referensi '+esc(v.nama_penyedia)+'">':'<span class="vendor-evidence-no-photo">Foto referensi belum diunggah</span>')+'</div></div>').join('');
    vendorPhotoPages.push('<section class="page vendor-evidence"><h2>LAMPIRAN REFERENSI PENYEDIA</h2><div class="vendor-evidence-grid">'+cards+'</div></section>');
  }
  const vendorPhotoPagesHtml=vendorPhotoPages.join('');
  const priorityAttachmentCategories=['DPA / RKA','Data SIRUP'];
  const priorityAttachmentRank=f=>{const i=priorityAttachmentCategories.indexOf(String(f.kategori||'').trim());return i<0?99:i;};
  const isPriorityAttachment=f=>priorityAttachmentRank(f)<99;
  const isPdnAttachment=f=>/PDN|PRODUK DALAM NEGERI/i.test(String(f.kategori||'')+' '+String(f.nama_file||''));
  const isOtherDocsAttachment=f=>String(f.kategori||'').trim().toLowerCase()==='dokumen lainnya';
  const attachmentItems = files.filter(f=>f.signed_url&&(/^image\//i.test(f.mime_type||'')||/\.(jpe?g|png|webp)$/i.test(f.nama_file||'')));
  const buildImageAttachmentPages=(items)=>{const pages=[];for(let i=0;i<items.length;i+=2){const pair=items.slice(i,i+2);const slots=pair.map(f=>'<div class="attachment-slot"><h2 class="attachment-label">LAMPIRAN '+esc(String(f.kategori||'DOKUMEN PENDUKUNG').toUpperCase())+'</h2><img src="'+esc(f.signed_url)+'" alt="'+esc(f.nama_file)+'"></div>').join('');pages.push('<section class="page attachment-page '+(pair.length===1?'single':'double')+'">'+slots+'</section>');}return pages.join('');};
  const priorityImagePagesHtml=priorityAttachmentCategories.map(category=>buildImageAttachmentPages(attachmentItems.filter(f=>String(f.kategori||'').trim()===category))).join('');
  const attachmentPagesHtml=buildImageAttachmentPages(attachmentItems.filter(f=>!isPriorityAttachment(f)&&!isPdnAttachment(f)&&!isOtherDocsAttachment(f)))+buildImageAttachmentPages(attachmentItems.filter(f=>!isPriorityAttachment(f)&&isPdnAttachment(f)&&!isOtherDocsAttachment(f)))+buildImageAttachmentPages(attachmentItems.filter(f=>!isPriorityAttachment(f)&&isOtherDocsAttachment(f)));
  const pdfAttachmentItems=files.filter(f=>f.signed_url&&((f.mime_type||'').toLowerCase().includes('pdf')||/\.pdf$/i.test(f.nama_file||''))).sort((a,b)=>priorityAttachmentRank(a)-priorityAttachmentRank(b)||(isOtherDocsAttachment(a)?1:0)-(isOtherDocsAttachment(b)?1:0)||(isPdnAttachment(a)?1:0)-(isPdnAttachment(b)?1:0));
  const pdfAttachmentPagesHtml=pdfAttachmentItems.map((f,i)=>'<div class="pdf-attachment-source" data-pdf-url="'+esc(f.signed_url)+'" data-pdf-title="'+esc(f.kategori||'DOKUMEN PENDUKUNG')+'" data-pdf-name="'+esc(f.nama_file||('Lampiran '+(i+1)))+'" data-pdf-priority="'+(isPriorityAttachment(f)?'true':'false')+'"></div>').join('');
  const pdfRendererScript='<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"><\/script><script>(function(){window.__pdfAttachmentReady=(async function(){var sources=Array.from(document.querySelectorAll(".pdf-attachment-source"));if(!sources.length)return true;if(!window.pdfjsLib)throw new Error("Pustaka pembaca PDF tidak berhasil dimuat. Periksa koneksi internet lalu cetak ulang.");pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";var priorityCursor=document.getElementById("priority-attachments-anchor");for(var source of sources){var pdf=await pdfjsLib.getDocument({url:source.dataset.pdfUrl}).promise;for(var pageNo=1;pageNo<=pdf.numPages;pageNo++){var page=await pdf.getPage(pageNo);var base=page.getViewport({scale:1});var viewport=page.getViewport({scale:Math.min(4,2600/base.width,4200/base.height)});var canvas=document.createElement("canvas");var context=canvas.getContext("2d");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);await page.render({canvasContext:context,viewport:viewport}).promise;var section=document.createElement("section");section.className="page uploaded-pdf-page";section.setAttribute("aria-label",source.dataset.pdfTitle+" — "+source.dataset.pdfName+" — halaman "+pageNo+" dari "+pdf.numPages);section.appendChild(canvas);var anchor=source.dataset.pdfPriority==="true"?document.getElementById("priority-attachments-anchor"):null;if(anchor&&priorityCursor&&priorityCursor.parentNode){priorityCursor.parentNode.insertBefore(section,priorityCursor.nextSibling);priorityCursor=section;}else document.body.insertBefore(section,source);}}sources.forEach(function(source){source.remove();});return true;})().catch(function(error){document.querySelectorAll(".pdf-attachment-source").forEach(function(source){var warning=document.createElement("section");warning.className="page uploaded-pdf-page";warning.textContent="Gagal menampilkan lampiran PDF: "+(error&&error.message?error.message:String(error));var anchor=source.dataset.pdfPriority==="true"?document.getElementById("priority-attachments-anchor"):null;if(anchor&&anchor.parentNode)anchor.parentNode.insertBefore(warning,anchor.nextSibling);else document.body.insertBefore(warning,source);source.remove();});return false;});})();<\/script>';
  const reviewData = review.data;
  const reviewRows = (Array.isArray(reviewData?.hasil_reviu)?reviewData.hasil_reviu:[]).map((x,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(x.judul)+'<br><small>'+esc(x.pertanyaan)+'</small></td><td>'+esc(({sesuai:'Sesuai',tidak_sesuai:'Tidak sesuai',perlu_klarifikasi:'Perlu klarifikasi',perlu_dilengkapi:'Perlu dilengkapi',tidak_diperiksa:'Tidak diperiksa',belum_diperiksa:'Belum diperiksa'})[x.status]||x.status)+'</td><td>'+esc(x.catatan)+'</td></tr>').join('');
  const meta = [['Program',d.program],['Kegiatan',d.kegiatan],['Sub Kegiatan',d.subkegiatan],['Kode Rekening',d.kode_rekening],['Uraian Belanja',d.uraian_belanja],['Nilai Pagu',rp(d.nilai_pagu)],['Nilai HPS',rp(d.nilai_hps)],['Waktu Pengadaan',d.waktu_pengadaan],['Kualifikasi Penyedia',d.kualifikasi_penyedia],['Kode RUP',d.kode_rup]].map(x=>'<tr><th>'+esc(x[0])+'</th><td class="meta-colon">:</td><td class="meta-value">'+esc(x[1])+'</td></tr>').join('');
  const html = '<!doctype html><html><head><meta charset="utf-8"><title>Dokumen '+esc(d.nama_paket)+'</title><style>@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#111}body{font-family:"Bookman Old Style","Bookman",serif;font-size:11pt;line-height:1.18}.page{width:210mm;height:297mm;min-height:297mm;margin:0 auto;padding:12mm 17mm 14mm;page-break-after:always;break-after:page;position:relative;background:#fff;overflow:hidden}.page.content-page,.page.provider-summary{height:auto!important;min-height:0!important;max-height:none!important;overflow:visible!important;display:block!important;break-inside:auto!important;page-break-inside:auto!important;break-after:page;page-break-after:always}.content-page table,.provider-summary table{width:100%;break-inside:auto!important;page-break-inside:auto!important;border-collapse:collapse}.content-page thead,.provider-summary thead{display:table-header-group}.content-page tfoot,.provider-summary tfoot{display:table-footer-group}.content-page tr,.provider-summary tr{break-inside:avoid!important;page-break-inside:avoid!important}.content-page h2,.content-page h3,.content-page h4,.provider-summary h2{break-after:avoid;page-break-after:avoid}.content-page .similar-product-section,.content-page .vendor-product-group,.provider-summary .provider-product-group{break-inside:avoid!important;page-break-inside:avoid!important;-webkit-column-break-inside:avoid}.content-page .similar-product-section h4,.content-page .vendor-product-group h4,.provider-summary .provider-product-group h4{break-after:avoid!important;page-break-after:avoid!important;margin:3mm 0 2mm}.content-page .price-product-block,.content-page .total-hps-block{break-inside:avoid!important;page-break-inside:avoid!important;-webkit-column-break-inside:avoid}.content-page{ -webkit-box-decoration-break:clone;box-decoration-break:clone}.content-page .price-comparison tfoot{display:table-row-group;break-inside:avoid!important;page-break-inside:avoid!important}.content-page .total-hps-table{margin-top:2mm;break-inside:avoid!important;page-break-inside:avoid!important} .page:last-child{page-break-after:auto;break-after:auto}.plain-url{display:block;color:#17243a;font-size:8pt;overflow-wrap:anywhere;word-break:break-word;text-decoration:none}.review-summary-page{color:#24364b;font-family:Cambria,serif}.summary-kicker{font-family:Arial,sans-serif;font-size:8pt;font-weight:bold;letter-spacing:1.8px;color:#9a793e;text-align:center;margin:0 0 2mm}.summary-title{text-align:center;font-size:19pt;line-height:1.15;color:#17365d;letter-spacing:.3px;margin:0 0 2mm}.summary-lead{text-align:center;color:#64748b;font-size:9.5pt;margin:0 0 6mm}.summary-identity{display:grid;grid-template-columns:1.5fr 1fr .8fr;gap:3mm;padding:3.2mm 4mm;background:#f2f5f9;border-top:2px solid #b5965a;border-bottom:1px solid #d6dee8;margin:0 0 5mm}.summary-identity div{min-width:0}.summary-identity span{display:block;font-family:Arial,sans-serif;font-size:6.8pt;letter-spacing:.6px;color:#718096;margin-bottom:1mm}.summary-identity b{display:block;font-size:9pt;color:#1e3553;overflow-wrap:anywhere}.summary-section-label{font-family:Arial,sans-serif;font-size:8pt;font-weight:bold;letter-spacing:1px;color:#17365d;border-bottom:1px solid #c7d1dd;padding:0 0 1.5mm;margin:0 0 2.5mm}.summary-cards{display:flex;flex-direction:column;gap:2.5mm}.summary-card{display:grid;grid-template-columns:42mm 1fr;border:1px solid #d6dee8;border-left:3px solid #b5965a;background:#fff;break-inside:avoid;page-break-inside:avoid}.summary-card-head{display:flex;align-items:flex-start;gap:2.5mm;padding:3mm;background:#f5f7fa;color:#17365d;font-size:9.5pt;line-height:1.2}.summary-number{font-family:Arial,sans-serif;font-size:9pt;font-weight:bold;color:#9a793e;min-width:7mm}.summary-card-body{padding:2.8mm 3.5mm;font-size:8.5pt;line-height:1.3;color:#334155;overflow-wrap:anywhere}.summary-card-body br{display:block;content:"";margin-bottom:1mm}.summary-guidance{border-top:1px solid #e2e8f0;margin:2mm 0 0;padding:1.8mm 0 0;color:#64748b;font-size:7.8pt;font-style:italic}.selected-review-narratives{margin:5mm 0;padding:4mm;background:#f3f7fb;border:1px solid #d8e3ef;border-radius:3mm}.selected-review-notes{display:grid;gap:3mm}.selected-review-note{background:#fff;padding:3mm;border-left:3px solid #2b6d9e;border-radius:1mm}.selected-review-note b{font-size:10pt;color:#1b4265}.selected-review-note p{font-size:9.5pt;line-height:1.35;margin:2mm 0 0;white-space:normal}.selected-review-narratives .summary-section-label{margin-bottom:3mm}.summary-closing{margin:4mm 0 0;padding:3mm 4mm;background:#f6f7f9;border:1px solid #dbe2ea;border-radius:1mm}.summary-closing b{font-family:Arial,sans-serif;font-size:7.5pt;letter-spacing:.8px;color:#17365d}.summary-closing p{font-size:8.3pt;line-height:1.3;margin:1.5mm 0 0;color:#475569}h1,h2{text-align:center;margin:0 0 8mm;font-weight:bold}h1{font-size:16pt}h2{font-size:14pt}h3{font-size:12pt;margin:7mm 0 3mm}p{margin:0 0 4mm;text-align:justify}.head{display:block;width:100%;margin:0 0 5mm;padding:0;border:0;text-align:center;font-size:10pt;line-height:1.1}.head-image{display:block;width:100%;margin:0 0 5mm}.head-image img{display:block;width:100%;height:auto;max-height:48mm;object-fit:fill;margin:0 auto}.head-fallback{width:100%;text-align:center;border-bottom:1.2mm double #111;padding:0 0 3mm;margin:0 0 5mm}.head-fallback b{font-size:12pt}.head-fallback .agency{font-size:16pt;font-weight:bold}.letter-title{text-align:center;font-size:11pt;margin:0 0 0.5mm}.letter-no{text-align:center;font-weight:bold;font-size:10pt;margin:0 0 5mm;white-space:pre-wrap;word-spacing:normal;letter-spacing:0.3mm;min-height:6mm}.letter-meta{margin:0 0 5mm}.letter-meta p{display:grid;grid-template-columns:22mm 4mm minmax(0,1fr);column-gap:0;text-align:left;margin:0 0 1mm;align-items:start}.letter-meta p span:nth-child(2){text-align:center}.address{margin:0 0 5mm;line-height:1.08}.body-copy{text-indent:10mm}.meta{width:100%;table-layout:fixed;border-collapse:collapse;margin:1mm 0 4mm;font-size:11pt}.meta td,.meta th{border:0;padding:0.35mm 0.5mm;vertical-align:top;background:transparent;line-height:1.08}.meta th{width:31%;font-weight:normal;text-align:left}.meta .meta-colon{width:4mm;text-align:center;padding-left:0;padding-right:0}.meta .meta-value{width:auto;text-align:left;overflow-wrap:anywhere;word-break:normal} .pdn-priority-section{display:block;margin:4mm 0 5mm;break-inside:avoid!important;page-break-inside:avoid!important;-webkit-column-break-inside:avoid}.pdn-priority-section h3{margin:0 0 3mm;break-after:avoid!important;page-break-after:avoid!important}.pdn-priority-section p{margin:0 0 2mm}.pdn-detail-list{margin:2mm 0 3mm 5mm;padding-left:5mm}.pdn-detail-list li{margin:0 0 1.5mm;line-height:1.25}.pdn-detail-list b{font-weight:700}.similar-product-table{font-size:9pt;line-height:1.12}.similar-product-table th,.similar-product-table td{padding:1.6mm 1.4mm;vertical-align:top}.similar-product-table th:first-child,.similar-product-table td:first-child{text-align:center;white-space:nowrap}.similar-product-table th:last-child,.similar-product-table td:last-child{white-space:nowrap;overflow-wrap:normal;word-break:keep-all}.similar-product-table .amount-cell{text-align:right}.recommendation-product-section{margin:4mm 0 5mm;padding:3mm 4mm;border-left:1.2mm solid #173e64;background:#f6f8fb;break-inside:avoid;page-break-inside:avoid}.recommendation-product-section h4{margin:0 0 2mm;font-size:11pt}.recommendation-product-section p{margin:0 0 2mm}.recommendation-product-section p:last-child{margin-bottom:0}.recommended-product-name{font-weight:900;font-size:12pt;letter-spacing:.15px}.data-table{width:100%;max-width:100%;table-layout:fixed;border-collapse:collapse;font-size:11pt;margin:3mm 0 7mm;overflow-wrap:anywhere;word-break:break-word}.data-table td,.data-table th{overflow-wrap:anywhere;word-break:break-word}.provider-summary-table{width:100%;table-layout:fixed;font-size:8.2pt;margin:2mm 0 4mm}.provider-summary-table th,.provider-summary-table td{padding:1.1mm .8mm;font-size:8.2pt;line-height:1.1;vertical-align:middle;overflow-wrap:anywhere;word-break:normal}.provider-summary-table th:first-child,.provider-summary-table td:first-child{width:4%;text-align:center;white-space:nowrap;padding-left:.2mm;padding-right:.2mm;font-variant-numeric:tabular-nums}.provider-summary-table th:nth-child(4),.provider-summary-table td:nth-child(4){white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums}.provider-summary-table th:nth-child(5),.provider-summary-table td:nth-child(5){overflow-wrap:normal;word-break:normal}.provider-summary-table th:nth-child(6),.provider-summary-table td:nth-child(6){text-align:center}.provider-summary .sign{margin-top:8mm}.data-table td,.data-table th{border:1px solid #333;padding:2mm;vertical-align:top}.data-table th{background:#f2f2f2;text-align:center}.specification-table{table-layout:fixed}.specification-table th,.specification-table td{padding:1.7mm 1.2mm;font-size:10pt;line-height:1.15}.specification-table th.volume-heading{white-space:nowrap;word-break:keep-all;overflow-wrap:normal}.vendor-list-table{table-layout:fixed}.vendor-list-table th:first-child,.vendor-list-table td:first-child{text-align:center;white-space:nowrap}.vendor-list-table .qr-cell{text-align:center;vertical-align:middle}.product-qr{display:block;width:25mm;height:25mm;max-width:100%;object-fit:contain;margin:0 auto}.product-link-cell{font-size:8.5pt;line-height:1.15;overflow-wrap:anywhere;word-break:break-all}.product-link-cell a{color:#00e;text-decoration:underline}.price-comparison{font-size:9pt;table-layout:fixed}.price-comparison th,.price-comparison td{padding:1.5mm 1mm;font-size:9pt;line-height:1.12}.price-comparison th:first-child,.price-comparison td:first-child{width:7%;text-align:center;white-space:nowrap}.price-comparison th:nth-child(2),.price-comparison td:nth-child(2){width:23%}.price-comparison th:nth-child(3),.price-comparison td:nth-child(3){width:18%}.price-comparison th:nth-child(4),.price-comparison td:nth-child(4){width:17%}.price-comparison th:nth-child(5),.price-comparison td:nth-child(5){width:18%}.price-comparison th:nth-child(6),.price-comparison td:nth-child(6){width:17%}.price-comparison .amount-cell{white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums}.vendor-list-table th,.vendor-list-table td{overflow-wrap:anywhere;word-break:normal}.specification-table .amount-cell{white-space:nowrap;word-break:normal;overflow-wrap:normal;text-align:right;font-size:9pt;font-variant-numeric:tabular-nums}.specification-table td:nth-child(4),.specification-table td:nth-child(5){white-space:nowrap;text-align:center} .product-photo-wrap{width:100%;margin:4mm 0 1mm;text-align:center;break-inside:avoid}.product-photo{display:block;width:100%;max-width:100%;height:auto;max-height:110mm;object-fit:contain;margin:0 auto;break-inside:avoid}.sign{display:flex;justify-content:space-between;align-items:flex-start;gap:18mm;text-align:center;margin:5mm 0 0;break-inside:avoid;page-break-inside:avoid}.sign .signature-cell{width:50%;min-width:0;font-size:11pt;line-height:1.15}.signature-role{min-height:5mm}.signature-space{width:44mm;height:15mm;margin:0 auto;display:flex;align-items:center;justify-content:center;overflow:hidden}.signature-space img{display:block!important;width:42mm!important;height:12mm!important;max-width:none!important;max-height:none!important;object-fit:contain!important;object-position:center center;margin:0 auto}.signature-space.ppk-stamped{position:relative;width:44mm;height:15mm;overflow:visible}.signature-space.ppk-stamped img.signature-ink{position:relative;z-index:2;width:42mm!important;height:12mm!important;object-fit:contain!important}.signature-space.ppk-stamped img.official-stamp{position:absolute!important;z-index:5;left:50%;top:100%;transform:translate(-50%,-50%) rotate(-5deg);width:40mm!important;height:40mm!important;max-width:none!important;max-height:none!important;object-fit:contain!important;opacity:.72;mix-blend-mode:multiply;filter:saturate(1.2) contrast(1.08);pointer-events:none}.signature-space img.ppbj-signature{width:42mm!important;height:15mm!important;object-fit:contain!important}.note{font-size:9pt}.placeholder{border:1px dashed #777;padding:12px;margin-top:15px}.vendor-evidence{padding:12mm 17mm 14mm}.vendor-evidence h2{font-size:13pt;margin:0 0 5mm;padding-bottom:2mm;border-bottom:1px solid #333}.vendor-evidence-grid{height:258mm;display:flex;flex-direction:column;gap:3mm}.vendor-evidence-item{height:calc((258mm - 6mm)/3);min-height:0;display:flex;flex-direction:column;overflow:hidden;border-bottom:1px solid #c7cdd5;padding:0 0 3mm}.vendor-evidence-info{display:flex;flex-direction:column;gap:1.5mm;font-size:9pt;line-height:1.15;margin-bottom:2mm}.vendor-evidence-info b{font-size:10pt}.vendor-evidence-image{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden}.vendor-evidence-image img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;margin:auto}.vendor-evidence-no-photo{font-size:9pt;color:#778394;border:1px dashed #b8c2ce;padding:12mm 8mm;text-align:center;width:100%}.page.uploaded-pdf-page{width:210mm!important;height:297mm!important;min-height:297mm!important;max-height:297mm!important;margin:0 auto!important;padding:0!important;display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:center!important;overflow:hidden!important;box-sizing:border-box!important;break-after:page!important;page-break-after:always!important}.uploaded-pdf-page canvas{display:block;flex:0 0 auto;max-width:210mm!important;max-height:297mm!important;width:auto!important;height:auto!important;object-fit:contain;image-rendering:auto}.attachment-page{display:flex;flex-direction:column;align-items:stretch;justify-content:space-evenly;gap:5mm;padding:12mm 17mm 14mm}.attachment-page .attachment-slot{width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;break-inside:avoid}.attachment-page .attachment-label{width:100%;font-size:13pt;text-align:center;font-weight:bold;margin:0 0 4mm;padding:0 0 2mm;border-bottom:1px solid #333}.attachment-page.double .attachment-slot{height:132mm}.attachment-page.double .attachment-slot img{display:block;width:100%;height:112mm;object-fit:contain;object-position:center;margin:0 auto}.attachment-page.single .attachment-slot{height:271mm}.attachment-page.single .attachment-slot img{display:block;width:100%;height:250mm;object-fit:contain;object-position:center;margin:0 auto}@media screen{body{background:#e8ebef}.page{margin:10mm auto;box-shadow:0 2px 12px #0002}}@media print{body{background:#fff}.page{margin:0;box-shadow:none;min-height:297mm}}.summary-product-block{margin:0 0 3mm;break-inside:avoid;page-break-inside:avoid}.summary-product-block h4{font:700 8.5pt Arial,sans-serif;color:#173e63;background:#edf3f8;padding:2mm;margin:0 0 1.5mm;border-left:2px solid #b5965a}.summary-product-meta{display:grid;grid-template-columns:32mm 1fr;gap:1mm 2mm;font-size:7.5pt;margin:0 0 1.5mm}.summary-product-meta span,.summary-provider-card span{color:#68798c}.summary-product-meta b,.summary-provider-card b{font-weight:600;overflow-wrap:anywhere}.summary-provider-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2mm;align-items:start}.summary-provider-card{border:1px solid #d6dee8;border-radius:1.5mm;padding:2mm;min-width:0;font-size:7.2pt;line-height:1.25;break-inside:avoid;page-break-inside:avoid}.summary-provider-card>div:not(.summary-provider-title){display:grid;grid-template-columns:1fr;gap:.5mm;padding:.8mm 0;border-bottom:1px solid #edf1f5}.summary-provider-title{font:700 7.5pt Arial,sans-serif;color:#173e63;margin-bottom:1mm}.provider-check-table{width:100%;border-collapse:collapse;font-size:7.5pt}.provider-check-table th,.provider-check-table td{border:1px solid #aebdca;padding:1.5mm;vertical-align:top}.provider-check-table th{background:#edf3f8;text-align:left}.review-summary-page .summary-first-card{break-inside:auto!important;page-break-inside:auto!important}.work-page .reference-card-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2.5mm}.work-page .reference-card-grid .reference-card{width:100%!important;min-width:0!important;margin:0!important}.work-page .reference-card-grid .reference-card .reference-detail-grid{grid-template-columns:1fr}.work-page .reference-card-grid .reference-card{font-size:7.5pt}.work-page .reference-card-grid .reference-card-title{font-size:8pt;padding:2mm}.work-page .reference-card-grid .reference-card-body{padding:2mm}.work-page .reference-card-grid .reference-photo img{max-width:100%;max-height:28mm}.work-page .reference-section{margin-top:2mm}.work-page .reference-section>h3{margin-bottom:2mm}.work-page .meta{margin-bottom:2mm}.work-page>p{margin-bottom:2mm;padding:2mm 3mm}.work-page .doc-title{margin-bottom:2mm;padding-bottom:2mm}'+`
/* Premium one-product-per-A4 review worksheet */
@page{size:A4 portrait;margin:10mm 11mm 11mm 11mm}
body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","SF Pro Text","Helvetica Neue",Arial,sans-serif!important;color:#172b43}
.premium-work-page{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif!important;display:flex!important;flex-direction:column!important;gap:2.2mm!important;height:276mm!important;min-height:0!important;max-height:276mm!important;overflow:hidden!important;padding:0!important;break-after:page!important;page-break-after:always!important;break-inside:avoid!important;page-break-inside:avoid!important;color:#20344b!important;font-size:7.3pt!important;line-height:1.2!important}
.premium-work-top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1.2mm solid #c5a15c;padding:0 0 2mm}.premium-eyebrow{font-size:6.3pt;letter-spacing:1.4px;font-weight:800;color:#718198}.premium-work-top h2{font-size:15pt;line-height:1.05;margin:1mm 0 0;color:#142f4d;font-weight:800;letter-spacing:-.4px}.premium-product-index{background:#173b60;color:white;border-radius:2mm;padding:2mm 3mm;font-size:7pt;font-weight:800;letter-spacing:.8px;white-space:nowrap}.premium-product-name{font-size:11pt;font-weight:800;color:#173b60;line-height:1.15;margin-top:.2mm}.premium-package-line{display:flex;justify-content:space-between;gap:4mm;color:#6b7d91;font-size:6.5pt;border-bottom:.25mm solid #dbe3ec;padding-bottom:1.5mm}.premium-product-layout{display:grid;grid-template-columns:minmax(0,1fr) 35mm;gap:3mm;align-items:stretch}.premium-section-title{display:flex;justify-content:space-between;align-items:center;font-size:7pt;letter-spacing:.7px;font-weight:850;color:#173b60;border-bottom:.35mm solid #c5a15c;padding:0 0 1mm;margin-bottom:1.4mm}.premium-facts{display:grid;grid-template-columns:1fr 1fr;gap:1.5mm 3mm}.premium-facts>div{min-width:0;border-bottom:.2mm solid #e5ebf1;padding:.6mm 0}.premium-facts small,.premium-provider-grid small,.premium-provider-note small{display:block;color:#75869a;font-size:5.9pt;font-weight:650;margin-bottom:.35mm}.premium-facts b{display:block;font-size:6.8pt;font-weight:700;overflow-wrap:anywhere}.premium-product-image{border: .3mm solid #dbe3ec;border-radius:2mm;display:flex;align-items:center;justify-content:center;padding:1.5mm;min-height:30mm;background:#f7f9fc}.premium-product-image img{max-width:100%;max-height:34mm;object-fit:contain}.premium-no-photo{text-align:center;color:#99a6b5;font-size:6pt;font-weight:700;letter-spacing:.7px}.premium-reference-heading{margin:0!important}.premium-reference-heading span{font-size:5.8pt;color:#73849a}.premium-provider-grid-wrap{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2mm;align-items:start}.premium-provider{min-width:0;border:.3mm solid #d9e2eb;border-radius:2mm;overflow:hidden;background:#fff;break-inside:avoid!important;page-break-inside:avoid!important}.premium-provider>header{display:grid;grid-template-columns:6mm minmax(0,1fr) auto;align-items:center;gap:1.2mm;padding:1.6mm 2mm;background:#f0f4f8;border-bottom:.25mm solid #d9e2eb}.premium-provider>header span{font-size:6pt;color:#fff;background:#244f76;border-radius:1mm;text-align:center;padding:1mm 0;font-weight:800}.premium-provider>header b{font-size:7pt;color:#173b60;overflow-wrap:anywhere}.premium-provider>header strong{font-size:7pt;color:#176448;white-space:nowrap}.premium-provider-grid{display:grid;grid-template-columns:1fr 1fr;gap:1.2mm 2mm;padding:1.6mm 2mm}.premium-provider-grid>div{min-width:0;border-bottom:.2mm solid #edf1f5;padding-bottom:.7mm}.premium-provider-grid b{display:block;font-size:6.1pt;line-height:1.15;overflow-wrap:anywhere}.premium-provider-note{margin:0 2mm 1mm;padding:1.2mm 1.5mm;background:#f7f9fb;border-left:.7mm solid #c5a15c}.premium-provider-note p{font-size:5.9pt;line-height:1.15;margin:0;overflow-wrap:anywhere}.premium-provider-tkdn{font-size:5.8pt;padding:0 2mm 1mm;font-weight:700}.premium-provider-photo{padding:0 2mm 1mm}.premium-provider-photo img{max-width:100%;max-height:18mm;object-fit:contain}.premium-provider-link{border-top:.2mm solid #edf1f5;margin:0 2mm;padding:1mm 0 1.5mm;font-size:5.5pt;overflow-wrap:anywhere}.premium-provider-link span{display:block;color:#75869a;font-size:5.4pt}.premium-provider-link a{color:#285d8a;overflow-wrap:anywhere;word-break:break-word}.premium-price-summary{display:grid;grid-template-columns:1fr 1fr;gap:2mm;background:#edf3f8;border:.3mm solid #d8e2eb;border-left:1mm solid #c5a15c;border-radius:2mm;padding:2mm 2.5mm;margin-top:auto}.premium-price-summary small{display:block;color:#708197;font-size:5.8pt;font-weight:800;letter-spacing:.4px}.premium-price-summary b{display:block;color:#173b60;font-size:10pt;font-weight:850;margin-top:.5mm}
/* Final balanced A4 worksheet layout */
@page{size:A4 portrait;margin:10mm 11mm 11mm}
.premium-work-page{width:188mm!important;height:276mm!important;min-height:276mm!important;max-height:276mm!important;margin:0 auto!important;padding:2mm 1.5mm 1.5mm!important;gap:2.6mm!important;overflow:hidden!important}
.premium-work-top{align-items:center!important;padding:0 0 2.5mm!important;margin:0 0 1mm!important}
.premium-work-top h2{font-size:15.5pt!important;line-height:1.12!important;margin:2mm 0 2mm!important;letter-spacing:-.25px!important}
.premium-eyebrow{font-size:6.5pt!important;letter-spacing:1.25px!important}
.premium-product-name{font-size:11.5pt!important;margin:0 0 .7mm!important}
.premium-package-line{display:grid!important;grid-template-columns:1fr 1fr!important;gap:3mm!important;padding:0 0 2mm!important;margin:0!important}
.premium-package-line span:last-child{text-align:right!important}
.premium-product-layout{grid-template-columns:minmax(0,1fr) 34mm!important;gap:3.5mm!important;align-items:stretch!important}
.premium-product-data{min-width:0!important}
.premium-section-title{font-size:7.2pt!important;letter-spacing:.65px!important;margin-bottom:1.8mm!important;padding-bottom:1.2mm!important}
.premium-facts{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:1.2mm 4mm!important}
.premium-facts>div{display:grid!important;grid-template-columns:minmax(23mm,29mm) 2mm minmax(0,1fr)!important;align-items:start!important;gap:0!important;padding:1mm 0!important;min-width:0!important}
.premium-facts small,.premium-provider-grid small{font-size:6.1pt!important;line-height:1.2!important;margin:0!important;color:#687b90!important}
.premium-facts i,.premium-provider-grid i{font-style:normal!important;text-align:center!important;font-size:6.4pt!important;color:#8a98a8!important;line-height:1.2!important}
.premium-facts b{font-size:6.7pt!important;line-height:1.2!important;min-width:0!important;font-weight:650!important}
.premium-product-image{min-height:32mm!important;padding:2mm!important;background:#f7f9fc!important}
.premium-product-image img{max-width:100%!important;max-height:38mm!important;object-fit:contain!important}
.premium-reference-heading{margin:0!important;padding-top:.4mm!important}
.premium-provider-grid-wrap{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:2.5mm!important;align-items:stretch!important;width:100%!important}
.premium-provider{width:100%!important;min-width:0!important;border:.3mm solid #d3dee9!important;border-radius:2mm!important}
.premium-provider>header{grid-template-columns:7mm minmax(0,1fr) auto!important;gap:1.5mm!important;padding:2mm 2.3mm!important}
.premium-provider>header b{font-size:7.4pt!important;line-height:1.15!important}
.premium-provider>header strong{font-size:7.2pt!important}
.premium-provider-grid{display:grid!important;grid-template-columns:1fr!important;gap:0!important;padding:1.8mm 2.4mm!important}
.premium-provider-grid>div{display:grid!important;grid-template-columns:minmax(31mm,38mm) 2mm minmax(0,1fr)!important;gap:0!important;align-items:start!important;padding:1mm 0!important}
.premium-provider-grid b{font-size:6.4pt!important;line-height:1.2!important;min-width:0!important;font-weight:650!important}
.premium-provider-note{margin:0 2.4mm 1.4mm!important;padding:1.5mm 1.8mm!important}
.premium-provider-note small{font-size:5.9pt!important}
.premium-provider-note p{font-size:6.1pt!important;line-height:1.2!important}
.premium-provider-tkdn{font-size:6pt!important;padding:0 2.4mm 1.3mm!important}
.premium-provider-photo{padding:0 2.4mm 1.4mm!important}
.premium-provider-photo img{max-width:100%!important;max-height:20mm!important;object-fit:contain!important}
.premium-provider-link{margin:0 2.4mm!important;padding:1.3mm 0 1.8mm!important;font-size:5.9pt!important;line-height:1.2!important}
.premium-provider-link span{font-size:5.8pt!important}
.premium-price-summary{margin-top:auto!important;gap:3mm!important;padding:2.5mm 3mm!important}
.premium-price-summary small{font-size:6pt!important}
.premium-price-summary b{font-size:10.5pt!important}
.premium-work-foot{font-size:5.9pt!important;line-height:1.2!important;padding-top:1.4mm!important}
@media print{.premium-work-page{width:188mm!important;height:276mm!important;min-height:276mm!important;max-height:276mm!important;margin:0 auto!important;padding:2mm 1.5mm 1.5mm!important;break-after:page!important;page-break-after:always!important}.premium-provider-grid-wrap{grid-template-columns:repeat(2,minmax(0,1fr))!important}.premium-provider,.premium-facts>div,.premium-provider-grid>div{break-inside:avoid!important;page-break-inside:avoid!important}}
@media screen{.premium-work-page{width:188mm!important;max-width:188mm!important;margin:8mm auto!important;padding:2mm 1.5mm!important}}

/* Print refinement v2: enlarge worksheet content and use A4 printable area */
@page{size:A4 portrait!important;margin:9mm 10mm 10mm!important}
@media print{
  html,body{width:100%!important;margin:0!important;padding:0!important}
  .page.premium-work-page{width:190mm!important;height:278mm!important;min-height:278mm!important;max-height:278mm!important;margin:0 auto!important;padding:1mm 0!important;overflow:hidden!important}
  .premium-work-page{gap:4mm!important;font-size:8.4pt!important;line-height:1.28!important;justify-content:flex-start!important}
  .premium-work-top{padding-bottom:3mm!important;margin-bottom:1mm!important;border-bottom-width:1.5mm!important}
  .premium-eyebrow{font-size:7.4pt!important;letter-spacing:1.4px!important}
  .premium-work-top h2{font-size:18pt!important;line-height:1.12!important;margin:2mm 0!important}
  .premium-product-index{font-size:8pt!important;padding:2.5mm 4mm!important}
  .premium-product-name{font-size:14pt!important;line-height:1.18!important;margin:0 0 1mm!important}
  .premium-package-line{font-size:8pt!important;padding-bottom:2.5mm!important}
  .premium-product-layout{grid-template-columns:minmax(0,1fr) 42mm!important;gap:4mm!important}
  .premium-section-title{font-size:8.5pt!important;padding-bottom:1.8mm!important;margin-bottom:2.4mm!important}
  .premium-facts{gap:2mm 4mm!important}
  .premium-facts>div{grid-template-columns:minmax(25mm,34mm) 3mm minmax(0,1fr)!important;padding:1.7mm 0!important}
  .premium-facts small{font-size:7.4pt!important;line-height:1.25!important}
  .premium-facts i{font-size:7.8pt!important}
  .premium-facts b{font-size:8.1pt!important;line-height:1.28!important}
  .premium-product-image{min-height:40mm!important;padding:2.5mm!important}
  .premium-product-image img{max-height:48mm!important}
  .premium-product-note{padding:2.5mm 3mm!important;margin:0!important}
  .premium-product-note strong{font-size:7.6pt!important}
  .premium-product-note p{font-size:7.8pt!important;line-height:1.28!important;margin:1mm 0 0!important}
  .premium-reference-heading{font-size:8.5pt!important;margin-top:1mm!important}
  .premium-reference-heading span{font-size:7pt!important}
  .premium-provider-grid-wrap{gap:3.5mm!important;align-items:stretch!important}
  .premium-provider>header{grid-template-columns:8mm minmax(0,1fr) auto!important;padding:2.8mm 3mm!important;gap:2mm!important}
  .premium-provider>header span{font-size:7.5pt!important;padding:1.4mm 0!important}
  .premium-provider>header b{font-size:8.8pt!important;line-height:1.2!important}
  .premium-provider>header strong{font-size:8.4pt!important}
  .premium-provider-grid{padding:2.5mm 3mm!important}
  .premium-provider-grid>div{grid-template-columns:minmax(31mm,39mm) 3mm minmax(0,1fr)!important;padding:1.3mm 0!important}
  .premium-provider-grid small{font-size:7.2pt!important;line-height:1.25!important}
  .premium-provider-grid i{font-size:7.5pt!important}
  .premium-provider-grid b{font-size:7.8pt!important;line-height:1.25!important}
  .premium-provider-note{margin:0 3mm 2mm!important;padding:2mm 2.5mm!important}
  .premium-provider-note small{font-size:7pt!important}
  .premium-provider-note p{font-size:7.5pt!important;line-height:1.25!important}
  .premium-provider-tkdn{font-size:7.2pt!important;padding:0 3mm 2mm!important}
  .premium-provider-photo{padding:0 3mm 2mm!important}
  .premium-provider-photo img{max-height:28mm!important;width:auto!important;max-width:100%!important;object-fit:contain!important}
  .premium-provider-link{margin:0 3mm!important;padding:2mm 0 2.5mm!important;font-size:7pt!important;line-height:1.25!important}
  .premium-provider-link span{font-size:6.8pt!important}
  .premium-price-summary{margin-top:auto!important;gap:4mm!important;padding:3.5mm 4mm!important}
  .premium-price-summary small{font-size:7.2pt!important}
  .premium-price-summary b{font-size:12pt!important}
  .premium-work-foot{font-size:7pt!important;line-height:1.25!important;padding-top:2mm!important}
}

/* Provider evidence layout v3: clean alignment, readable catalog screenshots */
@media print{
  @page{size:A4 portrait!important;margin:9mm 10mm 10mm!important}
  .page.premium-work-page{width:190mm!important;height:278mm!important;min-height:278mm!important;max-height:278mm!important;padding:1mm 0!important;overflow:hidden!important}
  .premium-work-page{gap:3mm!important;line-height:1.22!important;color:#20344b!important}
  .premium-work-top{border-bottom:1.1mm solid #b99a55!important;padding-bottom:2.2mm!important;margin-bottom:.5mm!important}
  .premium-work-top h2{font-size:17pt!important}
  .premium-product-name{font-size:13pt!important}
  .premium-package-line{font-size:7.6pt!important;padding-bottom:1.8mm!important}
  .premium-product-layout{grid-template-columns:minmax(0,1fr) 39mm!important;gap:3mm!important}
  .premium-product-image{min-height:34mm!important;background:#fff!important;border:.25mm solid #d8dee6!important}
  .premium-product-image img{max-height:40mm!important}
  .premium-section-title{font-size:8pt!important;color:#29445f!important;border-bottom:.25mm solid #b99a55!important;margin-bottom:1.5mm!important}
  .premium-facts{gap:1mm 3mm!important}
  .premium-facts>div{grid-template-columns:27mm 3mm minmax(0,1fr)!important;padding:1.2mm 0!important;border-bottom:.18mm solid #e6e9ed!important}
  .premium-facts small{font-size:7pt!important}
  .premium-facts i{font-size:7.2pt!important}
  .premium-facts b{font-size:7.5pt!important}
  .premium-product-note{background:#f8f9fb!important;border: .2mm solid #dfe4ea!important;border-left:1mm solid #b99a55!important;border-radius:1.5mm!important;padding:2mm 2.5mm!important}
  .premium-product-note strong{font-size:7.2pt!important}
  .premium-product-note p{font-size:7.3pt!important;line-height:1.22!important}
  .premium-reference-heading{margin-top:.5mm!important}
  /* one provider per row, with its catalogue evidence enlarged on the right */
  .premium-provider-grid-wrap{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:2.5mm!important;align-items:stretch!important}
  .premium-provider{display:grid!important;grid-template-columns:minmax(0,1fr) 46mm!important;grid-template-rows:auto auto auto 1fr auto!important;column-gap:3mm!important;align-items:start!important;width:100%!important;background:#fff!important;border:.25mm solid #d4dbe3!important;border-radius:1.5mm!important;overflow:hidden!important;break-inside:avoid!important;page-break-inside:avoid!important}
  .premium-provider>header{grid-column:1/-1!important;display:grid!important;grid-template-columns:7mm minmax(0,1fr) auto!important;padding:2mm 2.5mm!important;gap:1.5mm!important;background:#f5f7f9!important;border-bottom:.2mm solid #dce2e8!important}
  .premium-provider>header span{background:#35536f!important;font-size:7pt!important}
  .premium-provider>header b{font-size:8.3pt!important}
  .premium-provider>header strong{font-size:8pt!important;color:#244c3d!important}
  .premium-provider-grid{grid-column:1!important;grid-row:2!important;display:grid!important;grid-template-columns:minmax(0,1fr)!important;padding:1.5mm 2.5mm!important;gap:0!important}
  .premium-provider-grid>div{display:grid!important;grid-template-columns:39mm 3mm minmax(0,1fr)!important;gap:0!important;align-items:start!important;padding:1.15mm 0!important;border-bottom:.18mm solid #edf0f3!important}
  .premium-provider-grid small{font-size:7pt!important;line-height:1.2!important;margin:0!important;color:#687789!important}
  .premium-provider-grid i{font-style:normal!important;text-align:center!important;font-size:7.2pt!important}
  .premium-provider-grid b{font-size:7.4pt!important;line-height:1.22!important;font-weight:650!important;overflow-wrap:anywhere!important}
  .premium-provider-note{grid-column:1!important;grid-row:3!important;margin:0 2.5mm 2mm!important;padding:1.8mm 2mm!important;background:#fbf8ef!important;border-left:.8mm solid #b99a55!important}
  .premium-provider-note small{font-size:6.7pt!important}
  .premium-provider-note p{font-size:7pt!important;line-height:1.2!important}
  .premium-provider-tkdn{grid-column:1!important;grid-row:4!important;font-size:7pt!important;padding:0 2.5mm 1.5mm!important}
  .premium-provider-photo{grid-column:2!important;grid-row:2/5!important;display:flex!important;align-items:center!important;justify-content:center!important;min-height:0!important;padding:2mm!important;margin:1.5mm 1.5mm 2mm 0!important;background:#fafbfd!important;border:.2mm solid #e0e5eb!important;border-radius:1mm!important}
  .premium-provider-photo img{display:block!important;width:100%!important;height:58mm!important;max-width:100%!important;max-height:58mm!important;object-fit:contain!important;object-position:center!important}
  .premium-provider-link{grid-column:1/-1!important;grid-row:5!important;margin:0 2.5mm!important;padding:1.5mm 0 2mm!important;border-top:.2mm solid #e7ebef!important;font-size:6.8pt!important;line-height:1.2!important}
  .premium-provider-link span{display:inline!important;font-size:6.6pt!important;margin-right:2mm!important}
  .premium-provider-link a{font-size:6.7pt!important;overflow-wrap:anywhere!important;word-break:break-all!important}
  .premium-price-summary{margin-top:auto!important;padding:2.5mm 3mm!important;gap:3mm!important;background:#f4f6f8!important;border:.2mm solid #d9dfe6!important;border-left:1mm solid #b99a55!important}
  .premium-price-summary small{font-size:6.7pt!important}
  .premium-price-summary b{font-size:10pt!important}
  .premium-work-foot{font-size:6.5pt!important;padding-top:1mm!important}
}

/* Final editorial print polish: quiet product marker, aligned details, separated sections */
@media print{
  @page{size:A4 portrait!important;margin:9mm 10mm 10mm!important}
  .page.premium-work-page{
    width:190mm!important;min-height:278mm!important;height:auto!important;max-height:none!important;
    margin:0 auto!important;padding:1mm 0!important;overflow:visible!important;
    display:block!important;break-inside:auto!important;page-break-inside:auto!important;
    break-after:page!important;page-break-after:always!important;
    -webkit-print-color-adjust:exact!important;print-color-adjust:exact!important
  }
  .premium-work-page>*{box-sizing:border-box!important;max-width:100%!important}
  .premium-work-page>*+*{margin-top:3.2mm!important}
  .premium-work-top{
    display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;align-items:end!important;
    gap:4mm!important;padding:0 0 2.4mm!important;margin:0!important;
    border-bottom:1mm solid #c3a15c!important;min-width:0!important
  }
  .premium-work-top>div:first-child{min-width:0!important}
  .premium-eyebrow{font-size:6.7pt!important;letter-spacing:1.15px!important;color:#778394!important}
  .premium-work-top h2{
    display:block!important;font-size:15pt!important;line-height:1.12!important;letter-spacing:-.15px!important;
    color:#1d354e!important;margin:1.4mm 0 0!important;white-space:normal!important;overflow-wrap:normal!important
  }
  .premium-product-index{
    display:inline-flex!important;align-items:center!important;justify-content:flex-end!important;
    align-self:end!important;white-space:nowrap!important;background:transparent!important;color:#9a793e!important;
    border:0!important;border-radius:0!important;box-shadow:none!important;padding:0 0 .5mm 2mm!important;
    margin:0!important;font-size:6.6pt!important;font-weight:750!important;letter-spacing:.8px!important
  }
  .premium-product-index:before{content:"";display:inline-block;width:2.8mm;height:.7mm;background:#c3a15c;margin-right:1.5mm}
  .premium-product-name{font-size:12pt!important;line-height:1.22!important;color:#203b58!important;margin:0!important}
  .premium-package-line{
    display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:4mm!important;
    font-size:7.3pt!important;line-height:1.25!important;padding:0 0 2mm!important;margin:0!important;
    border-bottom:.2mm solid #dfe4ea!important
  }
  .premium-package-line span{min-width:0!important;overflow-wrap:anywhere!important}
  .premium-package-line span:last-child{text-align:right!important}
  .premium-product-layout{
    display:grid!important;grid-template-columns:minmax(0,1fr) 42mm!important;gap:4mm!important;
    align-items:stretch!important;margin-top:3.2mm!important
  }
  .premium-product-data{min-width:0!important}
  .premium-section-title{
    display:flex!important;align-items:baseline!important;justify-content:space-between!important;
    font-size:7.7pt!important;line-height:1.2!important;letter-spacing:.45px!important;
    margin:0 0 1.8mm!important;padding:0 0 1.2mm!important;color:#304c68!important;
    border-bottom:.25mm solid #c3a15c!important
  }
  .premium-facts{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:0 4mm!important}
  .premium-facts>div{
    display:grid!important;grid-template-columns:25mm 3mm minmax(0,1fr)!important;align-items:start!important;
    gap:0!important;min-width:0!important;padding:1.35mm 0!important;border-bottom:.18mm solid #e8ebef!important
  }
  .premium-facts small{font-size:6.6pt!important;line-height:1.24!important;margin:0!important;color:#6e7d8d!important}
  .premium-facts i{font-size:6.8pt!important;line-height:1.24!important;font-style:normal!important;text-align:center!important;color:#8a96a3!important}
  .premium-facts b{font-size:7pt!important;line-height:1.25!important;font-weight:650!important;min-width:0!important;overflow-wrap:anywhere!important}
  .premium-product-image{
    min-height:35mm!important;padding:2mm!important;background:#fff!important;border:.25mm solid #dce2e8!important;
    border-radius:1.5mm!important;display:flex!important;align-items:center!important;justify-content:center!important
  }
  .premium-product-image img{display:block!important;max-width:100%!important;max-height:40mm!important;object-fit:contain!important}
  .premium-product-note{
    margin:3mm 0 0!important;padding:2.2mm 2.8mm!important;background:#faf9f5!important;
    border:.2mm solid #e5e2d8!important;border-left:1mm solid #c3a15c!important;border-radius:1.2mm!important
  }
  .premium-product-note strong{font-size:6.8pt!important;line-height:1.2!important;letter-spacing:.3px!important;color:#566679!important}
  .premium-product-note p{font-size:7pt!important;line-height:1.3!important;margin:1mm 0 0!important;overflow-wrap:anywhere!important}
  .premium-reference-heading{margin:3.4mm 0 1.8mm!important;padding:0 0 1.2mm!important}
  .premium-reference-heading span{font-size:6.6pt!important;color:#7d8793!important}
  .premium-provider-grid-wrap{
    display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:3mm!important;
    align-items:stretch!important;width:100%!important;margin:0!important
  }
  .premium-provider{
    display:grid!important;grid-template-columns:minmax(0,1fr) 65mm!important;
    grid-template-rows:auto auto auto auto!important;column-gap:3mm!important;align-items:start!important;
    width:100%!important;min-width:0!important;margin:0!important;background:#fff!important;
    border:.25mm solid #d8dfe6!important;border-radius:1.4mm!important;overflow:hidden!important;
    break-inside:avoid!important;page-break-inside:avoid!important
  }
  .premium-provider>header{
    grid-column:1/-1!important;display:grid!important;grid-template-columns:6mm minmax(0,1fr) auto!important;
    align-items:center!important;gap:2mm!important;padding:2mm 2.7mm!important;
    background:#f6f7f8!important;border-bottom:.2mm solid #e0e5ea!important
  }
  .premium-provider>header span{font-size:6.7pt!important;color:#fff!important;background:#7e8b98!important;border-radius:.6mm!important;padding:1mm 0!important}
  .premium-provider>header b{font-size:8.2pt!important;line-height:1.2!important;color:#263e56!important}
  .premium-provider>header strong{font-size:8pt!important;color:#315a48!important;white-space:nowrap!important}
  .premium-provider-grid{
    grid-column:1!important;grid-row:2!important;display:grid!important;grid-template-columns:minmax(0,1fr)!important;
    gap:0!important;padding:1.4mm 2.7mm 1mm!important;margin:0!important;min-width:0!important
  }
  .premium-provider-grid>div{
    display:grid!important;grid-template-columns:37mm 3mm minmax(0,1fr)!important;
    gap:0!important;align-items:start!important;min-width:0!important;padding:1.4mm 0!important;
    border-bottom:.18mm solid #edf0f2!important
  }
  .premium-provider-grid small{font-size:6.7pt!important;line-height:1.25!important;margin:0!important;color:#6f7d8b!important}
  .premium-provider-grid i{display:block!important;font-style:normal!important;text-align:center!important;font-size:6.8pt!important;color:#89939d!important;line-height:1.25!important}
  .premium-provider-grid b{display:block!important;font-size:7pt!important;line-height:1.28!important;font-weight:650!important;min-width:0!important;overflow-wrap:anywhere!important}
  .premium-provider-note{
    grid-column:1!important;grid-row:3!important;margin:1.5mm 2.7mm 2mm!important;padding:1.8mm 2.2mm!important;
    background:#faf9f5!important;border-left:.8mm solid #c3a15c!important;border-radius:0 1mm 1mm 0!important
  }
  .premium-provider-note small{font-size:6.5pt!important;line-height:1.2!important;margin:0 0 .8mm!important;color:#6c7783!important}
  .premium-provider-note p{font-size:6.8pt!important;line-height:1.28!important;margin:0!important;overflow-wrap:anywhere!important}
  .premium-provider-tkdn{grid-column:1!important;grid-row:4!important;font-size:6.8pt!important;padding:0 2.7mm 2mm!important;margin:0!important}
  .premium-provider-photo{
    grid-column:2!important;grid-row:2/5!important;display:flex!important;align-items:flex-start!important;
    justify-content:center!important;width:auto!important;min-width:0!important;min-height:0!important;
    padding:2mm!important;margin:2mm 2mm 2mm 0!important;background:#fbfcfd!important;
    border:.2mm solid #e4e8ed!important;border-radius:1mm!important;overflow:hidden!important
  }
  .premium-provider-photo img{
    display:block!important;width:100%!important;height:64mm!important;max-width:100%!important;max-height:none!important;
    object-fit:cover!important;object-position:top center!important;border:0!important
  }
  .premium-provider-link{
    grid-column:1/-1!important;grid-row:5!important;display:flex!important;align-items:baseline!important;
    flex-wrap:wrap!important;gap:1.5mm!important;margin:0 2.7mm!important;padding:1.8mm 0 2.2mm!important;
    border-top:.2mm solid #e8ebef!important;font-size:6.7pt!important;line-height:1.25!important;overflow-wrap:anywhere!important
  }
  .premium-provider-link span{display:inline-block!important;font-size:6.5pt!important;color:#7a8591!important;margin:0!important;white-space:nowrap!important}
  .premium-provider-link a{display:inline!important;font-size:6.6pt!important;color:#315f91!important;overflow-wrap:anywhere!important;word-break:break-all!important}
  .premium-price-summary{
    display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:3mm!important;
    margin:3.5mm 0 0!important;padding:2.8mm 3.2mm!important;background:#f6f7f8!important;
    border:.2mm solid #dfe4e9!important;border-left:1mm solid #c3a15c!important;border-radius:1mm!important
  }
  .premium-price-summary small{font-size:6.5pt!important;line-height:1.2!important;color:#73808d!important}
  .premium-price-summary b{font-size:9.5pt!important;line-height:1.2!important;color:#2e4b68!important;margin-top:.8mm!important}
  .premium-work-foot{font-size:6.3pt!important;line-height:1.25!important;color:#74808c!important;padding-top:1.5mm!important;margin-top:2mm!important}
}
`+
"/* WEB VIEW = PDF: mirror final print declarations for premium A4 product worksheets */\n@media screen{\n.premium-work-page{width:188mm!important;height:276mm!important;min-height:276mm!important;max-height:276mm!important;margin:0 auto!important;padding:2mm 1.5mm 1.5mm!important;break-after:page!important;page-break-after:always!important}\n.premium-provider-grid-wrap{grid-template-columns:repeat(2,minmax(0,1fr))!important}\n.premium-provider,.premium-facts>div,.premium-provider-grid>div{break-inside:avoid!important;page-break-inside:avoid!important}\n.page.premium-work-page{width:190mm!important;height:278mm!important;min-height:278mm!important;max-height:278mm!important;margin:0 auto!important;padding:1mm 0!important;overflow:hidden!important}\n.premium-work-page{gap:4mm!important;font-size:8.4pt!important;line-height:1.28!important;justify-content:flex-start!important}\n.premium-work-top{padding-bottom:3mm!important;margin-bottom:1mm!important;border-bottom-width:1.5mm!important}\n.premium-eyebrow{font-size:7.4pt!important;letter-spacing:1.4px!important}\n.premium-work-top h2{font-size:18pt!important;line-height:1.12!important;margin:2mm 0!important}\n.premium-product-index{font-size:8pt!important;padding:2.5mm 4mm!important}\n.premium-product-name{font-size:14pt!important;line-height:1.18!important;margin:0 0 1mm!important}\n.premium-package-line{font-size:8pt!important;padding-bottom:2.5mm!important}\n.premium-product-layout{grid-template-columns:minmax(0,1fr) 42mm!important;gap:4mm!important}\n.premium-section-title{font-size:8.5pt!important;padding-bottom:1.8mm!important;margin-bottom:2.4mm!important}\n.premium-facts{gap:2mm 4mm!important}\n.premium-facts>div{grid-template-columns:minmax(25mm,34mm) 3mm minmax(0,1fr)!important;padding:1.7mm 0!important}\n.premium-facts small{font-size:7.4pt!important;line-height:1.25!important}\n.premium-facts i{font-size:7.8pt!important}\n.premium-facts b{font-size:8.1pt!important;line-height:1.28!important}\n.premium-product-image{min-height:40mm!important;padding:2.5mm!important}\n.premium-product-image img{max-height:48mm!important}\n.premium-product-note{padding:2.5mm 3mm!important;margin:0!important}\n.premium-product-note strong{font-size:7.6pt!important}\n.premium-product-note p{font-size:7.8pt!important;line-height:1.28!important;margin:1mm 0 0!important}\n.premium-reference-heading{font-size:8.5pt!important;margin-top:1mm!important}\n.premium-reference-heading span{font-size:7pt!important}\n.premium-provider-grid-wrap{gap:3.5mm!important;align-items:stretch!important}\n.premium-provider>header{grid-template-columns:8mm minmax(0,1fr) auto!important;padding:2.8mm 3mm!important;gap:2mm!important}\n.premium-provider>header span{font-size:7.5pt!important;padding:1.4mm 0!important}\n.premium-provider>header b{font-size:8.8pt!important;line-height:1.2!important}\n.premium-provider>header strong{font-size:8.4pt!important}\n.premium-provider-grid{padding:2.5mm 3mm!important}\n.premium-provider-grid>div{grid-template-columns:minmax(31mm,39mm) 3mm minmax(0,1fr)!important;padding:1.3mm 0!important}\n.premium-provider-grid small{font-size:7.2pt!important;line-height:1.25!important}\n.premium-provider-grid i{font-size:7.5pt!important}\n.premium-provider-grid b{font-size:7.8pt!important;line-height:1.25!important}\n.premium-provider-note{margin:0 3mm 2mm!important;padding:2mm 2.5mm!important}\n.premium-provider-note small{font-size:7pt!important}\n.premium-provider-note p{font-size:7.5pt!important;line-height:1.25!important}\n.premium-provider-tkdn{font-size:7.2pt!important;padding:0 3mm 2mm!important}\n.premium-provider-photo{padding:0 3mm 2mm!important}\n.premium-provider-photo img{max-height:28mm!important;width:auto!important;max-width:100%!important;object-fit:contain!important}\n.premium-provider-link{margin:0 3mm!important;padding:2mm 0 2.5mm!important;font-size:7pt!important;line-height:1.25!important}\n.premium-provider-link span{font-size:6.8pt!important}\n.premium-price-summary{margin-top:auto!important;gap:4mm!important;padding:3.5mm 4mm!important}\n.premium-price-summary small{font-size:7.2pt!important}\n.premium-price-summary b{font-size:12pt!important}\n.premium-work-foot{font-size:7pt!important;line-height:1.25!important;padding-top:2mm!important}\n.page.premium-work-page{width:190mm!important;height:278mm!important;min-height:278mm!important;max-height:278mm!important;padding:1mm 0!important;overflow:hidden!important}\n.premium-work-page{gap:3mm!important;line-height:1.22!important;color:#20344b!important}\n.premium-work-top{border-bottom:1.1mm solid #b99a55!important;padding-bottom:2.2mm!important;margin-bottom:.5mm!important}\n.premium-work-top h2{font-size:17pt!important}\n.premium-product-name{font-size:13pt!important}\n.premium-package-line{font-size:7.6pt!important;padding-bottom:1.8mm!important}\n.premium-product-layout{grid-template-columns:minmax(0,1fr) 39mm!important;gap:3mm!important}\n.premium-product-image{min-height:34mm!important;background:#fff!important;border:.25mm solid #d8dee6!important}\n.premium-product-image img{max-height:40mm!important}\n.premium-section-title{font-size:8pt!important;color:#29445f!important;border-bottom:.25mm solid #b99a55!important;margin-bottom:1.5mm!important}\n.premium-facts{gap:1mm 3mm!important}\n.premium-facts>div{grid-template-columns:27mm 3mm minmax(0,1fr)!important;padding:1.2mm 0!important;border-bottom:.18mm solid #e6e9ed!important}\n.premium-facts small{font-size:7pt!important}\n.premium-facts i{font-size:7.2pt!important}\n.premium-facts b{font-size:7.5pt!important}\n.premium-product-note{background:#f8f9fb!important;border: .2mm solid #dfe4ea!important;border-left:1mm solid #b99a55!important;border-radius:1.5mm!important;padding:2mm 2.5mm!important}\n.premium-product-note strong{font-size:7.2pt!important}\n.premium-product-note p{font-size:7.3pt!important;line-height:1.22!important}\n.premium-reference-heading{margin-top:.5mm!important}\n.premium-provider-grid-wrap{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:2.5mm!important;align-items:stretch!important}\n.premium-provider{display:grid!important;grid-template-columns:minmax(0,1fr) 46mm!important;grid-template-rows:auto auto auto 1fr auto!important;column-gap:3mm!important;align-items:start!important;width:100%!important;background:#fff!important;border:.25mm solid #d4dbe3!important;border-radius:1.5mm!important;overflow:hidden!important;break-inside:avoid!important;page-break-inside:avoid!important}\n.premium-provider>header{grid-column:1/-1!important;display:grid!important;grid-template-columns:7mm minmax(0,1fr) auto!important;padding:2mm 2.5mm!important;gap:1.5mm!important;background:#f5f7f9!important;border-bottom:.2mm solid #dce2e8!important}\n.premium-provider>header span{background:#35536f!important;font-size:7pt!important}\n.premium-provider>header b{font-size:8.3pt!important}\n.premium-provider>header strong{font-size:8pt!important;color:#244c3d!important}\n.premium-provider-grid{grid-column:1!important;grid-row:2!important;display:grid!important;grid-template-columns:minmax(0,1fr)!important;padding:1.5mm 2.5mm!important;gap:0!important}\n.premium-provider-grid>div{display:grid!important;grid-template-columns:39mm 3mm minmax(0,1fr)!important;gap:0!important;align-items:start!important;padding:1.15mm 0!important;border-bottom:.18mm solid #edf0f3!important}\n.premium-provider-grid small{font-size:7pt!important;line-height:1.2!important;margin:0!important;color:#687789!important}\n.premium-provider-grid i{font-style:normal!important;text-align:center!important;font-size:7.2pt!important}\n.premium-provider-grid b{font-size:7.4pt!important;line-height:1.22!important;font-weight:650!important;overflow-wrap:anywhere!important}\n.premium-provider-note{grid-column:1!important;grid-row:3!important;margin:0 2.5mm 2mm!important;padding:1.8mm 2mm!important;background:#fbf8ef!important;border-left:.8mm solid #b99a55!important}\n.premium-provider-note small{font-size:6.7pt!important}\n.premium-provider-note p{font-size:7pt!important;line-height:1.2!important}\n.premium-provider-tkdn{grid-column:1!important;grid-row:4!important;font-size:7pt!important;padding:0 2.5mm 1.5mm!important}\n.premium-provider-photo{grid-column:2!important;grid-row:2/5!important;display:flex!important;align-items:center!important;justify-content:center!important;min-height:0!important;padding:2mm!important;margin:1.5mm 1.5mm 2mm 0!important;background:#fafbfd!important;border:.2mm solid #e0e5eb!important;border-radius:1mm!important}\n.premium-provider-photo img{display:block!important;width:100%!important;height:58mm!important;max-width:100%!important;max-height:58mm!important;object-fit:contain!important;object-position:center!important}\n.premium-provider-link{grid-column:1/-1!important;grid-row:5!important;margin:0 2.5mm!important;padding:1.5mm 0 2mm!important;border-top:.2mm solid #e7ebef!important;font-size:6.8pt!important;line-height:1.2!important}\n.premium-provider-link span{display:inline!important;font-size:6.6pt!important;margin-right:2mm!important}\n.premium-provider-link a{font-size:6.7pt!important;overflow-wrap:anywhere!important;word-break:break-all!important}\n.premium-price-summary{margin-top:auto!important;padding:2.5mm 3mm!important;gap:3mm!important;background:#f4f6f8!important;border:.2mm solid #d9dfe6!important;border-left:1mm solid #b99a55!important}\n.premium-price-summary small{font-size:6.7pt!important}\n.premium-price-summary b{font-size:10pt!important}\n.premium-work-foot{font-size:6.5pt!important;padding-top:1mm!important}\n.page.premium-work-page{\n    width:190mm!important;min-height:278mm!important;height:auto!important;max-height:none!important;\n    margin:0 auto!important;padding:1mm 0!important;overflow:visible!important;\n    display:block!important;break-inside:auto!important;page-break-inside:auto!important;\n    break-after:page!important;page-break-after:always!important;\n    -webkit-print-color-adjust:exact!important;print-color-adjust:exact!important\n  }\n.premium-work-page>*{box-sizing:border-box!important;max-width:100%!important}\n.premium-work-page>*+*{margin-top:3.2mm!important}\n.premium-work-top{\n    display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;align-items:end!important;\n    gap:4mm!important;padding:0 0 2.4mm!important;margin:0!important;\n    border-bottom:1mm solid #c3a15c!important;min-width:0!important\n  }\n.premium-work-top>div:first-child{min-width:0!important}\n.premium-eyebrow{font-size:6.7pt!important;letter-spacing:1.15px!important;color:#778394!important}\n.premium-work-top h2{\n    display:block!important;font-size:15pt!important;line-height:1.12!important;letter-spacing:-.15px!important;\n    color:#1d354e!important;margin:1.4mm 0 0!important;white-space:normal!important;overflow-wrap:normal!important\n  }\n.premium-product-index{\n    display:inline-flex!important;align-items:center!important;justify-content:flex-end!important;\n    align-self:end!important;white-space:nowrap!important;background:transparent!important;color:#9a793e!important;\n    border:0!important;border-radius:0!important;box-shadow:none!important;padding:0 0 .5mm 2mm!important;\n    margin:0!important;font-size:6.6pt!important;font-weight:750!important;letter-spacing:.8px!important\n  }\n.premium-product-index:before{content:\"\";display:inline-block;width:2.8mm;height:.7mm;background:#c3a15c;margin-right:1.5mm}\n.premium-product-name{font-size:12pt!important;line-height:1.22!important;color:#203b58!important;margin:0!important}\n.premium-package-line{\n    display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:4mm!important;\n    font-size:7.3pt!important;line-height:1.25!important;padding:0 0 2mm!important;margin:0!important;\n    border-bottom:.2mm solid #dfe4ea!important\n  }\n.premium-package-line span{min-width:0!important;overflow-wrap:anywhere!important}\n.premium-package-line span:last-child{text-align:right!important}\n.premium-product-layout{\n    display:grid!important;grid-template-columns:minmax(0,1fr) 42mm!important;gap:4mm!important;\n    align-items:stretch!important;margin-top:3.2mm!important\n  }\n.premium-product-data{min-width:0!important}\n.premium-section-title{\n    display:flex!important;align-items:baseline!important;justify-content:space-between!important;\n    font-size:7.7pt!important;line-height:1.2!important;letter-spacing:.45px!important;\n    margin:0 0 1.8mm!important;padding:0 0 1.2mm!important;color:#304c68!important;\n    border-bottom:.25mm solid #c3a15c!important\n  }\n.premium-facts{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:0 4mm!important}\n.premium-facts>div{\n    display:grid!important;grid-template-columns:25mm 3mm minmax(0,1fr)!important;align-items:start!important;\n    gap:0!important;min-width:0!important;padding:1.35mm 0!important;border-bottom:.18mm solid #e8ebef!important\n  }\n.premium-facts small{font-size:6.6pt!important;line-height:1.24!important;margin:0!important;color:#6e7d8d!important}\n.premium-facts i{font-size:6.8pt!important;line-height:1.24!important;font-style:normal!important;text-align:center!important;color:#8a96a3!important}\n.premium-facts b{font-size:7pt!important;line-height:1.25!important;font-weight:650!important;min-width:0!important;overflow-wrap:anywhere!important}\n.premium-product-image{\n    min-height:35mm!important;padding:2mm!important;background:#fff!important;border:.25mm solid #dce2e8!important;\n    border-radius:1.5mm!important;display:flex!important;align-items:center!important;justify-content:center!important\n  }\n.premium-product-image img{display:block!important;max-width:100%!important;max-height:40mm!important;object-fit:contain!important}\n.premium-product-note{\n    margin:3mm 0 0!important;padding:2.2mm 2.8mm!important;background:#faf9f5!important;\n    border:.2mm solid #e5e2d8!important;border-left:1mm solid #c3a15c!important;border-radius:1.2mm!important\n  }\n.premium-product-note strong{font-size:6.8pt!important;line-height:1.2!important;letter-spacing:.3px!important;color:#566679!important}\n.premium-product-note p{font-size:7pt!important;line-height:1.3!important;margin:1mm 0 0!important;overflow-wrap:anywhere!important}\n.premium-reference-heading{margin:3.4mm 0 1.8mm!important;padding:0 0 1.2mm!important}\n.premium-reference-heading span{font-size:6.6pt!important;color:#7d8793!important}\n.premium-provider-grid-wrap{\n    display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:3mm!important;\n    align-items:stretch!important;width:100%!important;margin:0!important\n  }\n.premium-provider{\n    display:grid!important;grid-template-columns:minmax(0,1fr) 65mm!important;\n    grid-template-rows:auto auto auto auto!important;column-gap:3mm!important;align-items:start!important;\n    width:100%!important;min-width:0!important;margin:0!important;background:#fff!important;\n    border:.25mm solid #d8dfe6!important;border-radius:1.4mm!important;overflow:hidden!important;\n    break-inside:avoid!important;page-break-inside:avoid!important\n  }\n.premium-provider>header{\n    grid-column:1/-1!important;display:grid!important;grid-template-columns:6mm minmax(0,1fr) auto!important;\n    align-items:center!important;gap:2mm!important;padding:2mm 2.7mm!important;\n    background:#f6f7f8!important;border-bottom:.2mm solid #e0e5ea!important\n  }\n.premium-provider>header span{font-size:6.7pt!important;color:#fff!important;background:#7e8b98!important;border-radius:.6mm!important;padding:1mm 0!important}\n.premium-provider>header b{font-size:8.2pt!important;line-height:1.2!important;color:#263e56!important}\n.premium-provider>header strong{font-size:8pt!important;color:#315a48!important;white-space:nowrap!important}\n.premium-provider-grid{\n    grid-column:1!important;grid-row:2!important;display:grid!important;grid-template-columns:minmax(0,1fr)!important;\n    gap:0!important;padding:1.4mm 2.7mm 1mm!important;margin:0!important;min-width:0!important\n  }\n.premium-provider-grid>div{\n    display:grid!important;grid-template-columns:37mm 3mm minmax(0,1fr)!important;\n    gap:0!important;align-items:start!important;min-width:0!important;padding:1.4mm 0!important;\n    border-bottom:.18mm solid #edf0f2!important\n  }\n.premium-provider-grid small{font-size:6.7pt!important;line-height:1.25!important;margin:0!important;color:#6f7d8b!important}\n.premium-provider-grid i{display:block!important;font-style:normal!important;text-align:center!important;font-size:6.8pt!important;color:#89939d!important;line-height:1.25!important}\n.premium-provider-grid b{display:block!important;font-size:7pt!important;line-height:1.28!important;font-weight:650!important;min-width:0!important;overflow-wrap:anywhere!important}\n.premium-provider-note{\n    grid-column:1!important;grid-row:3!important;margin:1.5mm 2.7mm 2mm!important;padding:1.8mm 2.2mm!important;\n    background:#faf9f5!important;border-left:.8mm solid #c3a15c!important;border-radius:0 1mm 1mm 0!important\n  }\n.premium-provider-note small{font-size:6.5pt!important;line-height:1.2!important;margin:0 0 .8mm!important;color:#6c7783!important}\n.premium-provider-note p{font-size:6.8pt!important;line-height:1.28!important;margin:0!important;overflow-wrap:anywhere!important}\n.premium-provider-tkdn{grid-column:1!important;grid-row:4!important;font-size:6.8pt!important;padding:0 2.7mm 2mm!important;margin:0!important}\n.premium-provider-photo{\n    grid-column:2!important;grid-row:2/5!important;display:flex!important;align-items:flex-start!important;\n    justify-content:center!important;width:auto!important;min-width:0!important;min-height:0!important;\n    padding:2mm!important;margin:2mm 2mm 2mm 0!important;background:#fbfcfd!important;\n    border:.2mm solid #e4e8ed!important;border-radius:1mm!important;overflow:hidden!important\n  }\n.premium-provider-photo img{\n    display:block!important;width:100%!important;height:64mm!important;max-width:100%!important;max-height:none!important;\n    object-fit:cover!important;object-position:top center!important;border:0!important\n  }\n.premium-provider-link{\n    grid-column:1/-1!important;grid-row:5!important;display:flex!important;align-items:baseline!important;\n    flex-wrap:wrap!important;gap:1.5mm!important;margin:0 2.7mm!important;padding:1.8mm 0 2.2mm!important;\n    border-top:.2mm solid #e8ebef!important;font-size:6.7pt!important;line-height:1.25!important;overflow-wrap:anywhere!important\n  }\n.premium-provider-link span{display:inline-block!important;font-size:6.5pt!important;color:#7a8591!important;margin:0!important;white-space:nowrap!important}\n.premium-provider-link a{display:inline!important;font-size:6.6pt!important;color:#315f91!important;overflow-wrap:anywhere!important;word-break:break-all!important}\n.premium-price-summary{\n    display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:3mm!important;\n    margin:3.5mm 0 0!important;padding:2.8mm 3.2mm!important;background:#f6f7f8!important;\n    border:.2mm solid #dfe4e9!important;border-left:1mm solid #c3a15c!important;border-radius:1mm!important\n  }\n.premium-price-summary small{font-size:6.5pt!important;line-height:1.2!important;color:#73808d!important}\n.premium-price-summary b{font-size:9.5pt!important;line-height:1.2!important;color:#2e4b68!important;margin-top:.8mm!important}\n.premium-work-foot{font-size:6.3pt!important;line-height:1.25!important;color:#74808c!important;padding-top:1.5mm!important;margin-top:2mm!important}\n/* Keep preview spacing outside the A4 sheet; printed sheet has zero outer margin. */\n.page.premium-work-page{margin:8mm auto!important}\n}\n"+
'</style></head><body>'+
  '<section class="page">'+(letterheadUrl?'<div class="head-image"><img src="'+letterheadUrl+'" alt="Kop surat '+esc(d.nama_opd_snapshot)+'"></div>':'<div class="head-fallback"><b>PEMERINTAH KABUPATEN LABUHANBATU SELATAN</b><br><span class="agency">'+esc(d.nama_opd_snapshot)+'</span><br>'+esc(d.alamat_opd_snapshot)+'</div>')+'<h1 class="letter-title">SURAT PESANAN</h1><div class="letter-no">NOMOR : '+esc(d.nomor_surat||'       /              /             /              /2026')+'</div><div class="letter-meta"><p><span>Lampiran</span><span>:</span><span>1 (Satu) Lembar</span></p><p><span>Perihal</span><span>:</span><span>Permohonan '+esc(d.uraian_belanja||d.nama_paket)+'</span></p></div><div class="address">Kepada Yth :<br>Sdr. Pejabat Pengadaan '+esc(d.nama_opd_snapshot)+'<br>Kabupaten Labuhanbatu Selatan<br>Di_<br>Tempat</div><p>Dengan Hormat,</p><p class="body-copy">Dalam rangka mendukung pelaksanaan kegiatan operasional, kami bermaksud untuk melakukan Permohonan Pengadaan : '+esc(d.uraian_belanja||d.nama_paket)+' melalui belanja '+esc(d.metode_pengadaan||'e-katalog')+'.</p><p class="body-copy">Adapun Permohonan Pengadaan : '+esc(d.uraian_belanja||d.nama_paket)+' ini telah dialokasikan dalam:</p><table class="meta">'+meta+'</table><p class="body-copy">Adapun jenis barang beserta spesifikasi teknis yang dibutuhkan (terlampir)</p><p class="body-copy">Demikian permohonan pesanan ini diperbuat untuk dilaksanakan dan dipenuhi, atas kerjasamanya yang baik kami ucapkan terima kasih.</p><p style="text-align:center;margin-top:4mm">Kotapinang, '+(d.tanggal_surat?new Date(d.tanggal_surat+'T00:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'}):'................................')+'</p><div class="sign">'+signatureBlock('PPTK')+''+signatureBlock('PPK')+'</div></section><div id="priority-attachments-anchor"></div>'+priorityImagePagesHtml+
  '<section class="page content-page"><h2>LAMPIRAN PERMOHONAN PESANAN</h2><h3>A. Spesifikasi Teknis</h3><table class="data-table specification-table"><colgroup><col style="width:6%"><col style="width:13%"><col style="width:17%"><col style="width:10%"><col style="width:8%"><col style="width:16%"><col style="width:16%"><col style="width:14%"></colgroup><tr><th>No.</th><th>Nama Barang</th><th>Spesifikasi</th><th class="volume-heading">Volume</th><th>Satuan</th><th>Pagu DPA/RKA</th><th>Harga Hasil Survei E-Katalog (HPS Satuan)</th><th>Jumlah HPS</th></tr>'+rows+'</table>'+similarProductSections+recommendationSections+'<section class="pdn-priority-section"><h3>B. Prioritas Produk Dalam Negeri dan UMKM</h3>'+pdnSummaryHtml+'<p>Kualifikasi penyedia: '+esc(d.kualifikasi_penyedia)+'</p></section><h3>C. Data Penyedia</h3>'+providerGroups+'</section>'+
  '<section class="page provider-summary content-page"><h2>RINGKASAN REFERENSI PENYEDIA</h2>'+providerSummaryRows+'<p class="note">Daftar ini merupakan ringkasan referensi penyedia dan bukan penetapan pemenang. Verifikasi, evaluasi, negosiasi, dan penetapan akhir dilakukan oleh pejabat berwenang.</p><div class="sign">'+signatureBlock('PPTK')+''+signatureBlock('PPK')+'</div></section>'+
  vendorPhotoPagesHtml+attachmentPagesHtml+pdfAttachmentPagesHtml+pdfRendererScript+'</body></html>';
  return html;
}

const defaultOfficialSignature=signer=>{const base=import.meta.env.BASE_URL||'/';const name=String(signer?.nama_snapshot||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();const key=name.includes('TRY FATRA KHAZANAH')?'try-fatra-signature.svg':name.includes('RINA ERIANTI ARITONANG')?'rina-signature.svg':name.includes('DEWI HAZRIANI')?'dewi-signature.svg':'';return key?base+key:'';};
const ppbjSignatureData=import.meta.env.BASE_URL+'ali-akbar-signature.png';
export async function buildCoordinationHtml(db,id){
  const [s,review,officials]=await Promise.all([
    db.from('surat').select('*').eq('id',id).single(),
    db.from('reviu').select('*').eq('surat_id',id).order('created_at',{ascending:false}).limit(1).maybeSingle(),
    db.from('surat_pejabat').select('*').eq('surat_id',id).order('created_at')
  ]);
  for(const q of [s,review,officials])if(q.error)throw q.error;
  if(!review.data)throw new Error('Data koordinasi belum tersimpan. Simpan formulir terlebih dahulu.');
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const d=s.data,raw=Array.isArray(review.data.hasil_reviu)?review.data.hasil_reviu[0]||{}:{};
  const signers=officials.data||[];
  for(const x of signers)if(x.tanda_tangan_path_snapshot){const q=await db.storage.from('tanda-tangan').createSignedUrl(x.tanda_tangan_path_snapshot,300);x.signature_url=q.data?.signedUrl||'';}
  const date=v=>{if(!v)return '................................';const x=new Date(v+'T00:00:00');return Number.isNaN(x.getTime())?esc(v):x.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'});};
  const weekday=v=>{if(!v)return '........';const x=new Date(v+'T00:00:00');return Number.isNaN(x.getTime())?'........':x.toLocaleDateString('id-ID',{weekday:'long'});};
  const time=(v)=>v?esc(String(v).includes('WIB')?v:v+' WIB'):'........ WIB';
  const number=raw.nomor_berita_acara_koordinasi||'...../E-PURCHAS/PP/.............../......../2026';
  const meetingDate=raw.tanggal_koordinasi||'';
  const opd=esc(d.nama_opd_snapshot||'................................');
  const packageName=esc(d.nama_paket||'................................');
  const signatureBlock=role=>{
    const p=signers.find(x=>String(x.peran||'').toUpperCase()===role);
    if(!p)return '<div class="signature-cell"><div class="signature-role">'+esc(role==='PPK'?'Pejabat Pembuat Komitmen':'Pejabat Pengadaan')+'</div><div class="signature-space"></div><b>(................................)</b></div>';
    const signatureSrc=p.signature_url||defaultOfficialSignature(p);
    return '<div class="signature-cell"><div class="signature-role">'+esc(p.jabatan_snapshot||p.peran)+'</div><div class="signature-space">'+(signatureSrc?'<img src="'+esc(signatureSrc)+'" alt="Tanda tangan '+esc(p.nama_snapshot)+'">':'')+'</div><b>'+esc(p.nama_snapshot||'')+'</b>'+(p.nip_snapshot?'<br>NIP. '+esc(p.nip_snapshot):'')+'</div>';
  };
  const ppbj='<div class="signature-cell"><div class="signature-role">Pejabat Pengadaan<br>Barang/Jasa</div><div class="signature-space"><img class="ppbj-signature" src="'+ppbjSignatureData+'" alt="Tanda tangan Ali Akbar"></div><b>ALI AKBAR, SE</b><br>NIP. 199203032022031004</div>';
  const paragraph='Pada hari ini, '+weekday(meetingDate)+' tanggal '+date(meetingDate)+', bertempat di Bagian Pengadaan Barang dan Jasa Sekretariat Daerah Kompleks Perkantoran Pemerintah Kabupaten Labuhanbatu Selatan Desa Sosopan Kotapinang, pukul '+time(raw.waktu_mulai)+' sampai dengan pukul '+time(raw.waktu_selesai)+', Pejabat Pengadaan bersama PPK/PPTK dan Tim Ahli/Teknis/Pendukung '+opd+' telah melaksanakan rapat koordinasi untuk mereviu dokumen persiapan pengadaan melalui e-purchasing. Reviu dilaksanakan dengan mengacu pada Peraturan Presiden Nomor 16 Tahun 2018 tentang Pengadaan Barang/Jasa Pemerintah beserta perubahannya dan Peraturan LKPP Nomor 2 Tahun 2026 tentang Katalog Elektronik dalam Pengadaan Barang/Jasa Pemerintah, untuk paket '+packageName+'. Hasil Reviu dapat dilihat sebagaimana terlampir.';
  return '<!doctype html><html><head><meta charset="utf-8"><title>Berita Acara Koordinasi - '+esc(d.nama_paket)+'</title><style>@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#111}body{font-family:Cambria,serif;font-size:11pt;line-height:1.25}.page{width:210mm;height:297mm;margin:0 auto;padding:18mm 16mm 17mm;background:#fff;position:relative;page-break-after:always;break-after:page}.page:last-child{page-break-after:auto;break-after:auto}.title{text-align:center;font-size:12pt;font-weight:bold;margin:0 0 1.5mm}.number{text-align:center;font-size:11pt;margin:0 0 12mm}.body{text-align:justify;text-indent:14mm;margin:0 0 7mm;line-height:1.28}.closing{text-align:justify;text-indent:14mm;margin-top:8mm}.sign{display:flex;justify-content:space-between;align-items:flex-start;gap:18mm;text-align:center;margin:10mm 0 0;break-inside:avoid}.signature-cell{width:50%;min-width:0;font-size:11pt;line-height:1.2}.signature-role{min-height:6mm}.signature-space{width:48mm;height:16mm;margin:0 auto;display:flex;align-items:center;justify-content:center;overflow:hidden}.signature-space img{display:block!important;width:48mm!important;height:14mm!important;max-width:none!important;max-height:none!important;object-fit:contain!important;object-position:center center;margin:0 auto}.small{font-size:10pt}@media screen{body{background:#e8ebef}.page{margin:10mm auto;box-shadow:0 2px 12px #0002}}@media print{body{background:#fff}.page{margin:0;box-shadow:none}}</style></head><body><section class="page"><h1 class="title">BERITA ACARA REVIU E-PURCHASING</h1><div class="number">Nomor: '+esc(number)+'</div><p class="body">'+esc(paragraph)+'</p><p class="closing">Demikian Berita Acara ini dibuat dan merupakan satu kesatuan dan bagian yang tidak terpisahkan dari dokumen pengadaan, untuk selanjutnya dapat dipergunakan sebagaimana mestinya.</p><p style="text-align:center;margin-top:8mm">'+ 'Kotapinang, '+date(meetingDate)+'</p><div class="sign">'+signatureBlock('PPK')+ppbj+'</div></section></body></html>';
  return html;
}
export async function openCoordinationPrint(db,id,preopenedWindow=null){
  const w=preopenedWindow||reservePrintWindow('Menyiapkan berita acara koordinasi...','Izinkan pop-up browser untuk mencetak berita acara koordinasi.');
  try{const html=await buildCoordinationHtml(db,id);await renderDocumentPdf(w,html);}
  catch(error){w.close();throw error;}
}

export async function buildReviewHtml(db,id){
  const [s,review,officials,items,providers,documents]=await Promise.all([
    db.from('surat').select('*').eq('id',id).single(),
    db.from('reviu').select('*').eq('surat_id',id).order('created_at',{ascending:false}).limit(1).maybeSingle(),
    db.from('surat_pejabat').select('*').eq('surat_id',id).order('created_at'),
    db.from('detail_barang').select('*').eq('surat_id',id).order('nomor_urut'),
    db.from('penyedia').select('*').eq('surat_id',id).order('created_at'),
    db.from('dokumen_pendukung').select('*').eq('surat_id',id).order('nomor_urut')
  ]);
  for(const q of [s,review,officials,items,providers,documents])if(q.error)throw q.error;
  if(!review.data)throw new Error('Berita Acara Reviu belum tersimpan untuk surat ini.');
  const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const rp=v=>v==null||v===''?'—':new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(v));
  const d=s.data,r=review.data,goods=(items.data||[]).map(g=>{if(String(g.keterangan||'').startsWith('__PBJ_META__:')){try{return {...g,...JSON.parse(String(g.keterangan).slice(13))}}catch{}}return g;}),vendors=providers.data||[],signers=officials.data||[];
  let stampUrl='';if(d.opd_id){const {data:opd,error:opdError}=await db.from('opd').select('stempel_path').eq('id',d.opd_id).maybeSingle();if(opdError)throw opdError;if(opd?.stempel_path){const signed=await db.storage.from('tanda-tangan').createSignedUrl(opd.stempel_path,300);stampUrl=signed.data?.signedUrl||'';}}if(!stampUrl&&String(d.nama_opd_snapshot||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim()==='DINAS PERPUSTAKAAN DAN ARSIP')stampUrl=opdStampFallback;
  if(stampUrl)stampUrl=await makeStampTransparent(stampUrl);
  for(const x of goods)if(x.foto_produk_path){const q=await db.storage.from('foto-produk').createSignedUrl(x.foto_produk_path,300);x.foto_signed_url=q.data?.signedUrl||'';}
  for(const v of vendors){try{v.reference_detail=JSON.parse(v.keterangan||'{}');const path=v.reference_detail.foto_path;if(path){const q=await db.storage.from('dokumen-pendukung').createSignedUrl(path,300);v.reference_photo_url=q.data?.signedUrl||'';}}catch{v.reference_detail={};}}
  // Validasi indeks produk secara lokal untuk dokumen reviu; jangan arahkan indeks rusak ke produk terakhir.
  const vendorProductIndex=v=>{const raw=v.reference_detail?.product_index;return Number.isInteger(raw)&&raw>=0&&raw<goods.length?raw:-1;};
  const validVendors=vendors.filter(v=>vendorProductIndex(v)>=0);
  for(const x of signers)if(x.tanda_tangan_path_snapshot){const q=await db.storage.from('tanda-tangan').createSignedUrl(x.tanda_tangan_path_snapshot,300);x.signature_url=q.data?.signedUrl||'';}
  const uniqueDocuments=(documents.data||[]).filter((x,i,a)=>{const key=y=>String(y.kategori||'').trim().toLowerCase()+'|'+String(y.nama_file||'').trim().toLowerCase()+'|'+String(y.ukuran_bytes??'');return a.findIndex(y=>key(y)===key(x))===i});const supporting=uniqueDocuments.filter(x=>!['Data SIRUP','DPA / RKA','RKA','SIRUP'].includes(String(x.kategori||'').trim()));for(const x of supporting)if(x.storage_path){const q=await db.storage.from('dokumen-pendukung').createSignedUrl(x.storage_path,300);x.signed_url=q.data?.signedUrl||'';}
  const ppbjSignature='<div class="signature-cell ppbj-signature-cell"><div class="signature-role">PEJABAT PENGADAAN BARANG/JASA</div><div class="signature-space"><img class="ppbj-signature" src="'+ppbjSignatureData+'" alt="Tanda tangan Pejabat Pengadaan Barang/Jasa"></div><b>ALI AKBAR, SE</b><br>NIP. 199203032022031004</div>';
  const signatureBlock=role=>{
    const p=signers.find(x=>x.peran===role);
    if(!p)return '<div class="signature-cell">'+esc(role)+'<div class="signature-space"></div><b>(................................)</b></div>';
    const signatureSrc=p.signature_url||defaultOfficialSignature(p);
    const stamped=role==='PPK'&&stampUrl;return '<div class="signature-cell ppk-signature-cell"><div class="signature-role">'+esc(p.jabatan_snapshot||'PEJABAT PEMBUAT KOMITMEN')+'</div><div class="signature-space'+(stamped?' ppk-stamped':'')+'">'+(signatureSrc?'<img class="signature-ink" src="'+esc(signatureSrc)+'" alt="Tanda tangan '+esc(p.nama_snapshot)+'">':'<span class="signature-missing">Tanda tangan belum tersedia</span>')+(stamped?'<img class="official-stamp" src="'+esc(stampUrl)+'" alt="Stempel OPD">':'')+'</div><b>'+esc(p.nama_snapshot)+'</b>'+(p.nip_snapshot?'<br>NIP. '+esc(p.nip_snapshot):'')+'</div>';
  };
  const date=v=>{if(!v)return '—';const x=new Date(v+'T00:00:00');return Number.isNaN(x.getTime())?esc(v):x.toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'});};
  const category=(title)=>'<tr class="section-row"><th colspan="4">'+title+'</th></tr>';
  const checks=Array.isArray(r.hasil_reviu)?(r.hasil_reviu[0]||{}):{};
  const efficiencySettings=mergeEfficiencySettings(checks.analisis_efisiensi);
  
  const selectedNarrativeTemplates=(checks.narratives||[]).filter(x=>x&&String(x.text||'').trim()).map(x=>'<article class="selected-review-note"><small>'+esc(x.category||'Hasil Reviu')+'</small><b>'+esc(x.title||'Catatan pemeriksaan')+'</b><p>'+esc(x.text).replaceAll(String.fromCharCode(10),'<br>')+'</p></article>').join('');
  const selectedNarrativeSection=selectedNarrativeTemplates?'<section class="selected-review-narratives"><div class="summary-section-label">NARASI CHECKLIST HASIL REVIU</div><div class="selected-review-notes">'+selectedNarrativeTemplates+'</div></section>':'';
const selectedNarratives=(checks.items||[]).filter(x=>x.catatan&&String(x.catatan).trim()).map(x=>'<div class="selected-review-note"><b>'+esc(x.judul)+' — Hasil Pemeriksaan</b><p>'+esc(x.catatan).replaceAll('\n','<br>')+'</p></div>').join('');
  const reviewRow=(no,title,question,response)=>'<tr><td class="center">'+esc(no)+'</td><td>'+title+'</td><td>'+question+'</td><td>'+response+'</td></tr>';
  const contract=d.bentuk_kontrak||'Surat Pesanan';
  const method=d.metode_pengadaan||'E-purchasing';
  const methodKey=String(method).trim().toLowerCase();
  const legalBasis=({
    'e-purchasing':'Peraturan Presiden Nomor 16 Tahun 2018 sebagaimana diubah terakhir dengan Peraturan Presiden Nomor 46 Tahun 2025, Pasal 38 ayat (1) huruf a dan ayat (2); serta Peraturan LKPP Nomor 2 Tahun 2026 tentang Katalog Elektronik dalam Pengadaan Barang/Jasa Pemerintah.',
    'pengadaan langsung':'Peraturan Presiden Nomor 16 Tahun 2018 sebagaimana diubah terakhir dengan Peraturan Presiden Nomor 46 Tahun 2025, Pasal 38 ayat (1) huruf b dan ayat (3). Batas nilai dan ketentuan pelaksanaannya harus diperiksa sesuai jenis pengadaan.',
    'penunjukan langsung':'Peraturan Presiden Nomor 16 Tahun 2018 sebagaimana diubah terakhir dengan Peraturan Presiden Nomor 46 Tahun 2025, Pasal 38 ayat (1) huruf c serta ayat (4) dan ayat (5). Metode ini hanya digunakan apabila keadaan tertentu yang dipersyaratkan benar-benar terpenuhi.',
    'tender cepat':'Peraturan Presiden Nomor 16 Tahun 2018 sebagaimana diubah terakhir dengan Peraturan Presiden Nomor 46 Tahun 2025, Pasal 38 ayat (1) huruf d dan ayat (6).',
    'tender':'Peraturan Presiden Nomor 16 Tahun 2018 sebagaimana diubah terakhir dengan Peraturan Presiden Nomor 46 Tahun 2025, Pasal 38 ayat (1) huruf e dan ayat (7).'
  })[methodKey]||('Metode yang tercatat: '+method+'. Dasar hukum spesifik belum dapat dipetakan otomatis dari label ini; pastikan nama metode dan ketentuan yang digunakan diverifikasi sebelum dokumen ditetapkan.');
  const rows=[
    category('SPESIFIKASI TEKNIS'),
    category('REVIU UMUM SPESIFIKASI TEKNIS'),
    reviewRow('1','Spesifikasi Teknis','Spesifikasi teknis sudah terdefinisikan dengan jelas? Mohon tanggapannya','Sudah sesuai dengan kebutuhan paket.'),
    reviewRow('2','Sumber informasi dalam penetapan spesifikasi teknis','Mohon dijelaskan sumber informasi apa saja yang digunakan dalam penetapan spesifikasi teknis','Mengacu pada surat permohonan pesanan dan kebutuhan yang telah ditetapkan.'),
    reviewRow('3','Barang ber-TKDN dan PDN','Apakah saat perencanaan pengadaan PPK telah menyusun spesifikasi yang mengacu kepada PDN dan mengutamakan produk ber-TKDN?','Mengutamakan Produk Dalam Negeri dan produk ber-TKDN sesuai ketersediaan pada katalog.'),
    reviewRow('4','Surat pernyataan teknis (apabila diperlukan)','Adakah surat pernyataan teknis yang dibutuhkan pada paket ini?','Tidak diperlukan, kecuali dipersyaratkan sesuai karakteristik barang.'),
    reviewRow('5','Tingkat ketersediaan barang dan penyedia','Bagaimana potensi ketersediaan barang dan penyedia yang dibutuhkan pada paket ini?','Ketersediaan barang dan penyedia ditelusuri melalui Katalog Elektronik.'),
    category('REVIU SPESIFIKASI TEKNIS'),
    reviewRow('6','Kesesuaian ketentuan','Reviu spesifikasi teknis mengacu pada ketentuan pengadaan yang berlaku.','Sesuai dengan Perlem LKPP No. 2 Tahun 2026 dan Kepka LKPP No. 122 Tahun 2022 sebagaimana dicantumkan dalam template.'),
    category('HARGA PERKIRAAN SENDIRI'),
    category('REVIU UMUM HPS'),
    reviewRow('7','Nilai HPS (digunakan jika HPS > Rp100 juta)','Apakah HPS telah cukup dan sesuai dengan spesifikasi teknis dan ruang lingkup pekerjaan?',Number(d.nilai_hps||0)>100000000?rp(d.nilai_hps):'Nilai paket di bawah Rp100.000.000,00.'),
    reviewRow('8','Dasar penyusunan HPS','Apakah HPS disusun berdasarkan RAB perencanaan, informasi pasar terkini, dan/atau pembanding pekerjaan sejenis?','Mengacu pada dokumen perencanaan dan informasi/pembanding harga yang tersedia.'),
    reviewRow('9','Ketersediaan anggaran','Apakah paket ini sudah tersedia pada DPA TA 2026 revisi terakhir?',''+(d.nilai_pagu?'Sudah, sesuai data paket yang diinput.':'Perlu dikonfirmasi pada DPA TA 2026 revisi terakhir.')),
    reviewRow('10','Pencatatan SIRUP','Apakah paket ini sudah terdaftar dan diumumkan pada SIRUP? Mohon disebutkan ID RUP.',''+(d.kode_rup?'Sudah. ID RUP: '+esc(d.kode_rup):'Perlu dilengkapi ID RUP.')),
    reviewRow('11','Waktu pemanfaatan','Apakah proses pengadaan dapat selesai sesuai rencana penggunaan/pemanfaatan barang/jasa?','Diperkirakan dapat diselesaikan sesuai rencana penggunaan/pemanfaatan barang.'),
    reviewRow('12','Harga pembanding','Apakah ada harga pembanding untuk produk yang sama?',''+(vendors.length?'Ada, berdasarkan referensi penyedia yang dicatat pada dokumen.':'Perlu dilengkapi bukti harga pembanding.')),
    reviewRow('13','Tempat tujuan akhir','Mohon klarifikasi tempat tujuan akhir pengiriman barang.',''+esc(d.tujuan_pengiriman||d.alamat_opd_snapshot)),
    reviewRow('14','Pembayaran','Mohon diisikan metode pembayaran seperti pada rancangan kontrak.',''+esc(d.metode_pembayaran||'Pembayaran sekaligus setelah barang diterima dan diperiksa, sesuai ketentuan kontrak.')),
    category('RANCANGAN KONTRAK'),
    reviewRow('15','Bentuk kontrak','Mohon klarifikasi bentuk kontrak paket ini.',''+esc(contract)),
    category('PERSIAPAN PEMILIHAN OLEH PEJABAT PENGADAAN'),
    reviewRow('16','Penetapan metode pemilihan penyedia','Ditetapkan oleh Pejabat Pengadaan dengan diketahui PPK.',''+esc(method)),
    reviewRow('17','Dasar hukum sesuai metode pengadaan','Dasar hukum dicantumkan sesuai metode yang dipilih.',''+esc(legalBasis))
  ].join('');
  
  const checkText=(v,fallback)=>v&&String(v).trim()?esc(v):(fallback||'-');
  const vendorIndex=vendorProductIndex;
  // Use the category entered for each provider, not an older product-level snapshot.
  const getProviderCatalogCategory=(refs,fallback)=>{
    const categories=[...new Set(refs.map(v=>String(v.reference_detail?.kategori_katalog_penyedia||'').trim()).filter(Boolean))];
    return categories.length===1?categories[0]:categories.length>1?'Beragam (lihat kategori tiap penyedia)':(fallback||'Belum dicantumkan');
  };
  const productWorkPages=goods.map((g,i)=>{
    const refs=validVendors.filter(v=>vendorIndex(v)===i);
    const catalogCategoryLabel=getProviderCatalogCategory(refs,g.kategori_katalog||'—');
    const categoryLabel=({sesuai:'Sesuai',tidak_sesuai:'Tidak Sesuai',perlu_klarifikasi:'Perlu Klarifikasi',perlu_dilengkapi:'Perlu Dilengkapi',tidak_diperiksa:'Tidak Diperiksa',belum_diperiksa:'Belum Diperiksa'})[g.hasil_kategori]||'Belum diperiksa';
    const providerCards=refs.map((v,j)=>{
      const x=v.reference_detail||{};
      const kind=x.jenis_produk||'Belum diverifikasi';
      const providerStatus=({sesuai:'Sesuai',tidak_sesuai:'Tidak Sesuai',perlu_klarifikasi:'Perlu Klarifikasi'})[x.hasil_kategori_penyedia]||'Belum diperiksa';
      return '<article class="premium-provider"><header><span>0'+(j+1)+'</span><b>'+esc(v.nama_penyedia||'Nama penyedia belum diisi')+'</b><strong>'+rp(x.harga_satuan)+'</strong></header><div class="premium-provider-grid"><div><small>Produk pembanding</small><i>:</i><b>'+esc(goods[i]?.nama_barang||'—')+'</b></div><div><small>Lokasi</small><i>:</i><b>'+esc(x.lokasi||v.alamat||'—')+'</b></div><div><small>Kesesuaian spesifikasi</small><i>:</i><b>'+esc(x.kesesuaian||'Belum diisi')+'</b></div><div><small>Jenis / prioritas</small><i>:</i><b>'+esc(kind)+' · '+esc(x.prioritas||'—')+'</b></div><div><small>Kategori katalog INAPROC</small><i>:</i><b>'+esc(x.kategori_katalog_penyedia||'Belum dicantumkan')+'</b></div><div><small>Hasil pemeriksaan PPBJ</small><i>:</i><b>'+esc(providerStatus)+'</b></div></div><div class="premium-provider-note"><small>Catatan pemeriksaan kategori</small><p>'+esc(x.catatan_kategori_penyedia||'Belum diisi')+'</p></div>'+(kind==='TKDN'?'<div class="premium-provider-tkdn">TKDN / BMP: '+esc(x.nilai_tkdn||'—')+'% / '+esc(x.nilai_bmp||'—')+'%</div>':'')+(v.reference_photo_url?'<div class="premium-provider-photo"><img src="'+esc(v.reference_photo_url)+'" alt="Bukti produk katalog"></div>':'')+'<div class="premium-provider-link"><span>Tautan katalog</span>'+(x.link_produk?'<a href="'+esc(x.link_produk)+'">'+esc(x.link_produk)+'</a>':'—')+'</div></article>';
    }).join('');
    const priceReview=buildPriceReviewSummary(g,refs,i);
    const hps=priceReview.unitPrice;
    const priceReviewHtml='<div class="premium-price-rationale"><b>ALASAN DAN DASAR PEMBANDING HARGA</b><p>'+esc(priceReview.rationale)+'</p><div class="premium-price-rationale-meta"><span>Referensi dapat dibandingkan: <strong>'+priceReview.eligibleCount+' dari '+priceReview.totalCount+'</strong></span><span>Rentang pembanding: <strong>'+(priceReview.minPrice===null?'Belum tersedia':rp(priceReview.minPrice)+' – '+rp(priceReview.maxPrice))+'</strong></span><span>Metode hitung HPS: <strong>'+(priceReview.calculationMethod==='rata-rata_referensi_sesuai'?'Rata-rata referensi yang sesuai':'Harga input produk (fallback)')+'</strong></span></div></div>';
    return '<section class="page work-page premium-work-page"><div class="premium-work-top"><div><div class="premium-eyebrow">DOKUMEN HASIL PEMERIKSAAN · E-PURCHASING</div><h2>KERTAS KERJA REVIU PRODUK</h2></div><div class="premium-product-index">PRODUK '+String(i+1).padStart(2,'0')+'</div></div><div class="premium-product-name">'+esc(g.nama_barang||'Nama produk belum diisi')+'</div><div class="premium-package-line"><span>'+esc(d.nama_paket||'—')+'</span><span>'+esc(d.nama_opd_snapshot||'—')+'</span></div><div class="premium-product-layout"><div class="premium-product-data"><div class="premium-section-title">IDENTITAS & HASIL PEMERIKSAAN</div><div class="premium-facts"><div><small>Kategori kebutuhan</small><i>:</i><b>'+esc(g.kategori_kebutuhan||'—')+'</b></div><div><small>Kategori katalog</small><i>:</i><b>'+esc(catalogCategoryLabel)+'</b></div><div><small>Hasil pemeriksaan PPBJ</small><i>:</i><b>'+esc(categoryLabel)+'</b></div><div><small>Volume</small><i>:</i><b>'+esc(g.volume)+' '+esc(g.satuan)+'</b></div><div><small>Spesifikasi</small><i>:</i><b>'+esc(g.spesifikasi||'—')+'</b></div><div><small>Pagu DPA/RKA</small><i>:</i><b>'+rp(g.pagu_dpa_rka)+'</b></div><div><small>HPS satuan</small><i>:</i><b>'+rp(g.harga_satuan)+'</b></div></div></div><div class="premium-product-image">'+(g.foto_signed_url?'<img src="'+esc(g.foto_signed_url)+'" alt="'+esc(g.nama_barang)+'">':'<div class="premium-no-photo">FOTO PRODUK<br>TIDAK TERSEDIA</div>')+'</div></div><div class="premium-product-note"><strong>CATATAN / INDIKASI PEMERIKSAAN</strong><p>'+esc(g.catatan_kategori||'Belum ada catatan pemeriksaan untuk produk ini.')+'</p></div><div class="premium-section-title premium-reference-heading">REFERENSI PENYEDIA & KEWAJARAN HARGA <span>'+refs.length+' PENYEDIA</span></div><div class="premium-provider-grid-wrap'+(refs.length===3?' provider-count-3':'')+'">'+(providerCards||'<div class="empty-reference">Belum ada referensi penyedia untuk produk ini.</div>')+'</div><div class="premium-price-summary"><div><small>RATA-RATA REFERENSI</small><b>'+rp(hps)+'</b></div><div><small>HPS SATUAN PRODUK</small><b>'+rp(hps)+'</b></div><div><small>JUMLAH REFERENSI</small><b>'+refs.length+' Penyedia</b></div></div>'+priceReviewHtml+'<div class="premium-work-foot">Pemeriksaan berdasarkan spesifikasi, kewajaran harga, prioritas PDN/TKDN, dan bukti katalog yang tersedia. Penetapan akhir dilakukan oleh Pejabat Pengadaan.</div></section>';
  }).join('');

  // Analisis otomatis penyedia: seluruh angka diturunkan dari detail barang dan referensi yang tersimpan.
  // Ongkir tidak disimpan pada struktur data saat ini, sehingga tidak pernah diasumsikan nol atau direka.
  const analysisNumber=value=>{
    if(typeof value==='number')return Number.isFinite(value)&&value>0?value:0;
    const raw=String(value??'').trim();
    if(!raw)return 0;
    const normalized=raw.replace(/[^\d,.-]/g,'').replace(/\./g,'').replace(',','.');
    const number=Number(normalized);
    return Number.isFinite(number)&&number>0?number:0;
  };
  const analysisText=value=>String(value??'').trim().toLowerCase().replace(/\s+/g,' ');
  // Supplier names may contain invisible Unicode spacing/punctuation differences
  // across item references. Normalize identity separately from display/status text.
  const analysisSupplierKey=value=>{const raw=String(value??'').normalize('NFKC').trim();const normalized=raw.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');return normalized||raw.toLowerCase().replace(/\s+/g,' ');};
  const efficiencyAnalysis=analyzeProviderEfficiency({goods,providers:validVendors,settings:efficiencySettings});
  const analysisQty=good=>analysisNumber(good.volume);
  const analysisQuotesByItem=goods.map((good,index)=>validVendors.filter(v=>vendorIndex(v)===index).map(v=>{
    const detail=v.reference_detail||{};
    const price=analysisNumber(detail.harga_satuan);
    const quantity=analysisQty(good);
    const spec=analysisText(detail.kesesuaian);
    const productReview=analysisText(good.hasil_kategori);
    const providerReview=analysisText(detail.hasil_kategori_penyedia);
    const specOk=spec==='sesuai';
    const rejected=productReview==='tidak_sesuai'||providerReview==='tidak_sesuai'||spec==='tidak sesuai';
    const eligible=price>0&&quantity>0&&specOk&&!rejected;
    const reviewLabel=({sesuai:'Sesuai',tidak_sesuai:'Tidak sesuai',perlu_klarifikasi:'Perlu klarifikasi'})[providerReview]||'Belum diverifikasi';
    const productLabel=({sesuai:'Sesuai',tidak_sesuai:'Tidak sesuai',perlu_dilengkapi:'Perlu dilengkapi',tidak_diperiksa:'Tidak diperiksa'})[productReview]||'Belum diverifikasi';
    const priority=String(detail.prioritas||'Belum dicantumkan');
    const kind=String(detail.jenis_produk||'Belum diverifikasi');
    const tkdn=analysisNumber(detail.nilai_tkdn);
    return {provider:v,name:String(v.nama_penyedia||'Nama penyedia belum diisi').trim(),key:analysisSupplierKey(v.nama_penyedia),detail,price,quantity,total:price>0&&quantity>0?price*quantity:0,spec,specOk,eligible,rejected,reviewLabel,productLabel,priority,kind,tkdn};
  }));
  const analysisSuppliers=[];
  analysisQuotesByItem.flat().forEach(quote=>{
    if(!quote.key)return;
    let group=analysisSuppliers.find(x=>x.key===quote.key);
    if(!group){group={key:quote.key,name:quote.name,quotes:[]};analysisSuppliers.push(group);}
    group.quotes.push(quote);
  });
  const singleSupplierOptions=analysisSuppliers.map(group=>{
    const picks=goods.map((good,index)=>analysisQuotesByItem[index].filter(q=>q.key===group.key&&q.eligible).sort((a,b)=>a.price-b.price)[0]||null);
    const complete=goods.length>0&&picks.every(Boolean);
    return {name:group.name,picks,complete,total:complete?picks.reduce((sum,q)=>sum+q.total,0):0,transactions:complete?1:0};
  }).filter(x=>x.complete).sort((a,b)=>a.total-b.total);
  const mixedPicks=goods.map((good,index)=>analysisQuotesByItem[index].filter(q=>q.eligible).sort((a,b)=>a.price-b.price)[0]||null);
  const mixedComplete=goods.length>0&&mixedPicks.every(Boolean);
  const mixedSuppliers=mixedComplete?[...new Set(mixedPicks.map(q=>q.key))]:[];
  const mixedTotal=mixedComplete?mixedPicks.reduce((sum,q)=>sum+q.total,0):0;
  const bestSingle=singleSupplierOptions[0]||null;
  const mixedSupplierCount=mixedSuppliers.length;
  const totalQuotedRows=analysisQuotesByItem.reduce((sum,list)=>sum+list.length,0);
  const priorityPdnCount=analysisQuotesByItem.flat().filter(q=>analysisText(q.priority)==='pdn').length;
  const tkdnRecordedCount=analysisQuotesByItem.flat().filter(q=>analysisText(q.kind).includes('tkdn')&&q.tkdn>0).length;
  const technicalUnverifiedCount=analysisQuotesByItem.flat().filter(q=>!q.specOk&&!q.rejected).length;
  const amountLabel=value=>rp(value);
  const perItemAnalysisRows=goods.map((good,index)=>{
    const quotes=analysisQuotesByItem[index];
    if(!quotes.length)return '<tr><td class="auto-center">'+(index+1)+'</td><td>'+esc(good.nama_barang||'—')+'</td><td colspan="6" class="auto-muted">Belum ada referensi penyedia untuk barang ini.</td></tr>';
    return quotes.map((q,j)=>{
      const volume=String(good.volume??'—')+' '+String(good.satuan??'');
      const pdnTkdn=q.priority+' · '+q.kind+(q.tkdn>0?' · TKDN '+String(q.detail.nilai_tkdn)+'%':'');
      return '<tr><td class="auto-center">'+(j===0?index+1:'')+'</td><td>'+(j===0?esc(good.nama_barang||'—'):'')+'</td><td>'+esc(q.name)+'<br><small>Lokasi: '+esc(q.detail.lokasi||q.provider.alamat||'Belum dicantumkan')+'</small></td><td class="auto-money">'+(q.price>0?amountLabel(q.price):'Belum diisi')+'</td><td>'+esc(volume)+'</td><td class="auto-money">'+(q.total>0?amountLabel(q.total):'—')+'</td><td>'+esc(q.detail.kesesuaian||'Belum diisi')+'<br><small>'+esc(q.productLabel)+' / '+esc(q.reviewLabel)+'</small></td><td>'+esc(pdnTkdn)+'</td></tr>';
    }).join('');
  }).join('');
  const singleScenarioRows=singleSupplierOptions.slice(0,5).map((option,index)=>'<tr><td>'+(index+1)+'</td><td>'+esc(option.name)+'</td><td class="auto-center">1</td><td class="auto-money">'+amountLabel(option.total)+'</td><td>Seluruh '+goods.length+' barang memiliki referensi harga dan kesesuaian.</td></tr>').join('');
  const mixedScenarioRow=mixedComplete?'<tr><td>'+(singleSupplierOptions.length+1)+'</td><td>Kombinasi per barang</td><td class="auto-center">'+mixedSupplierCount+'</td><td class="auto-money">'+amountLabel(mixedTotal)+'</td><td>'+mixedPicks.map((q,index)=>esc(goods[index].nama_barang||'Barang '+(index+1))+': '+esc(q.name)).join('<br>')+'</td></tr>':'';
  const scenarioRows=(singleScenarioRows+mixedScenarioRow)||'<tr><td colspan="5" class="auto-muted">Belum tersedia alternatif dengan cakupan dan data harga yang cukup untuk dihitung secara menyeluruh.</td></tr>';
  const mixBreakdownRows=mixedComplete?mixedPicks.map((q,index)=>'<tr><td>'+(index+1)+'</td><td>'+esc(goods[index].nama_barang||'—')+'</td><td>'+esc(q.name)+'</td><td class="auto-money">'+amountLabel(q.price)+'</td><td>'+esc(goods[index].volume??'—')+' '+esc(goods[index].satuan??'')+'</td><td class="auto-money">'+amountLabel(q.total)+'</td></tr>').join(''):'<tr><td colspan="6" class="auto-muted">Kombinasi menyeluruh belum dapat dihitung karena masih ada barang tanpa referensi yang memenuhi kriteria perhitungan.</td></tr>';
  const oneVsMixSaving=bestSingle&&mixedComplete?Math.max(0,bestSingle.total-mixedTotal):0;
  const analysisSeed=(String(d.nama_paket||'')+goods.length+totalQuotedRows).split('').reduce((sum,ch)=>sum+ch.charCodeAt(0),0)%3;
  const analysisOpeners=['Dari hasil pemetaan referensi yang tersimpan,','Setelah membandingkan penawaran untuk setiap barang,','Berdasarkan rekapitulasi harga dan pemeriksaan teknis yang tersedia,'];
  let automaticConclusion='';
  if(!goods.length||!totalQuotedRows){
    automaticConclusion='Data barang atau referensi penyedia belum memadai untuk membentuk perbandingan biaya. Lengkapi referensi harga dan hasil pemeriksaan pada data yang sudah tersedia sebelum menggunakan kesimpulan perbandingan.';
  }else if(!mixedComplete){
    automaticConclusion=analysisOpeners[analysisSeed]+' belum seluruh barang memiliki referensi yang sekaligus mempunyai harga, volume, dan status kesesuaian yang dapat digunakan. Oleh karena itu, sistem belum menetapkan alternatif total satu penyedia maupun kombinasi beberapa penyedia. Referensi yang ada tetap ditampilkan sebagai bahan pemeriksaan lanjutan.';
  }else if(mixedSupplierCount===1){
    automaticConclusion=analysisOpeners[analysisSeed]+' '+esc(mixedPicks[0].name)+' merupakan alternatif dengan subtotal barang terendah pada seluruh barang yang dapat dibandingkan, dengan nilai '+amountLabel(mixedTotal)+'. Alternatif ini mencakup '+goods.length+' barang melalui satu penyedia, sehingga estimasi jumlah penyedia/pesanan lebih sederhana. Kesimpulan efisiensi akhir tetap perlu memperhatikan biaya pengiriman, waktu pemenuhan, dan bukti ketersediaan yang belum seluruhnya tercatat.';
  }else if(bestSingle&&oneVsMixSaving>0){
    automaticConclusion=analysisOpeners[analysisSeed]+' kombinasi beberapa penyedia menghasilkan subtotal barang '+amountLabel(oneVsMixSaving)+' lebih rendah daripada alternatif satu penyedia terendah ('+amountLabel(bestSingle.total)+' dibanding '+amountLabel(mixedTotal)+'). Namun, kombinasi tersebut melibatkan '+mixedSupplierCount+' penyedia/pesanan, sedangkan alternatif satu penyedia hanya 1. Selisih tersebut belum dapat dinyatakan sebagai penghematan akhir karena biaya pengiriman dan biaya tambahan belum tersedia untuk dibandingkan.';
  }else if(bestSingle){
    automaticConclusion=analysisOpeners[analysisSeed]+' alternatif satu penyedia terendah adalah '+esc(bestSingle.name)+' dengan subtotal '+amountLabel(bestSingle.total)+'. Kombinasi harga terendah per barang melibatkan '+mixedSupplierCount+' penyedia dengan subtotal '+amountLabel(mixedTotal)+'. Perbedaan biaya barang tidak menunjukkan keunggulan yang material berdasarkan data saat ini; jumlah pesanan, pengiriman, ketersediaan, dan pemenuhan tetap perlu dipertimbangkan.';
  }else{
    automaticConclusion=analysisOpeners[analysisSeed]+' belum ditemukan satu penyedia yang mempunyai referensi memenuhi kriteria untuk seluruh barang. Alternatif kombinasi per barang membentuk subtotal '+amountLabel(mixedTotal)+' melalui '+mixedSupplierCount+' penyedia. Alternatif ini dapat menjadi bahan pertimbangan, tetapi perlu menilai tambahan pengiriman, koordinasi, serta jadwal pemenuhan sebelum keputusan ditetapkan.';
  }
  const missingShipping='Tabel pada bagian ini menyajikan subtotal harga barang. Perbandingan total barang + ongkir, jumlah pengiriman, dan waktu pemenuhan dijelaskan pada halaman Analisis Efisiensi Penyedia berdasarkan estimasi yang diinput.';
  const automaticAnalysisHtml='<section class="page automatic-analysis-page"><div class="auto-analysis-kicker">ANALISIS OTOMATIS · BERDASARKAN DATA YANG TERSIMPAN</div><h2>ANALISIS PERBANDINGAN PENYEDIA</h2><p class="auto-analysis-lead">Perhitungan dibuat otomatis dari referensi penyedia per barang, volume, harga satuan, serta status pemeriksaan. Estimasi ongkir, jumlah pengiriman, dan waktu pemenuhan dibaca dari Panel Analisis Efisiensi pada formulir reviu.</p><div class="auto-analysis-facts"><div><span>JUMLAH BARANG</span><b>'+goods.length+'</b></div><div><span>REFERENSI PENYEDIA</span><b>'+totalQuotedRows+'</b></div><div><span>ALTERNATIF 1 PENYEDIA · CAKUPAN REFERENSI 100%</span><b>'+singleSupplierOptions.length+'</b></div><div><span>ALTERNATIF KOMBINASI</span><b>'+(mixedComplete?mixedSupplierCount+' penyedia':'Belum lengkap')+'</b></div></div><h3>01 · PERBANDINGAN HARGA PER BARANG</h3><table class="auto-analysis-table auto-analysis-items-table"><thead><tr><th>No.</th><th>Nama barang</th><th>Penyedia / lokasi</th><th>Harga satuan</th><th>Volume</th><th>Subtotal</th><th>Kesesuaian / hasil periksa</th><th>PDN / TKDN</th></tr></thead><tbody>'+perItemAnalysisRows+'</tbody></table><p class="auto-analysis-note">'+missingShipping+'</p><h3>02 · PERBANDINGAN SKENARIO PENGADAAN</h3><table class="auto-analysis-table auto-analysis-scenario-table"><thead><tr><th>No.</th><th>Skenario / penyedia</th><th>Estimasi penyedia / pesanan</th><th>Subtotal barang</th><th>Cakupan dan catatan</th></tr></thead><tbody>'+scenarioRows+'</tbody></table><h3>03 · RINCIAN KOMBINASI HARGA TERENDAH PER BARANG</h3><table class="auto-analysis-table auto-analysis-mix-table"><thead><tr><th>No.</th><th>Barang</th><th>Alternatif penyedia</th><th>Harga satuan</th><th>Volume</th><th>Subtotal</th></tr></thead><tbody>'+mixBreakdownRows+'</tbody></table><h3>04 · PERTIMBANGAN EFISIENSI DAN KELENGKAPAN DATA</h3><div class="auto-analysis-observations"><p><b>Jumlah transaksi/pesanan:</b> estimasi dihitung berdasarkan jumlah penyedia berbeda dalam skenario; satu penyedia diasumsikan satu pesanan, dan pelaksanaannya tetap perlu dikonfirmasi.</p><p><b>Pengiriman:</b> '+missingShipping+'</p><p><b>Spesifikasi:</b> alternatif hitung hanya memasukkan referensi yang berstatus kesesuaian “Sesuai”, memiliki harga dan volume, serta tidak ditandai “Tidak Sesuai”. '+(technicalUnverifiedCount?technicalUnverifiedCount+' referensi lain masih memerlukan verifikasi teknis atau data pendukung.':'Tidak ditemukan referensi tambahan yang ditandai perlu verifikasi teknis pada kolom kesesuaian.')+'</p><p><b>PDN/TKDN:</b> label prioritas PDN tercatat pada '+priorityPdnCount+' referensi; nilai TKDN numerik tercantum pada '+tkdnRecordedCount+' referensi. Angka/status ini ditampilkan sesuai data masukan dan tidak menggantikan pemeriksaan sertifikat atau bukti produk. Informasi UMKM tidak tersedia pada data referensi penyedia yang digunakan.</p></div><h3>05 · KESIMPULAN DAN REKOMENDASI HASIL REVIU</h3><div class="auto-analysis-conclusion"><p>'+automaticConclusion+'</p><small>Hasil ini merupakan analisis perbandingan awal berdasarkan data yang tersimpan, bukan penetapan pemenang atau keputusan pemilihan penyedia. Pejabat Pengadaan tetap melakukan pemeriksaan bukti dan menetapkan keputusan sesuai ketentuan yang berlaku.</small></div></section>';
  const effMoney=value=>value===null||value===undefined?'Belum diisi':rp(value);
  const effDays=value=>value===null||value===undefined?'Belum diisi':String(value)+' hari';
  const effSupplierRows=efficiencyAnalysis.suppliers.map((supplier,index)=>'<tr><td class="eff-center">'+(index+1)+'</td><td><b>'+esc(supplier.name)+'</b><small>'+supplier.covered+' dari '+supplier.totalGoods+' barang ('+supplier.coveragePercent+'%)</small></td><td class="eff-money">'+rp(supplier.productSubtotal)+'</td><td class="eff-money">'+effMoney(supplier.shippingCost)+'</td><td class="eff-money">'+(supplier.complete?effMoney(supplier.landedTotal):supplier.landedTotal===null?'Belum diisi':'Parsial · '+effMoney(supplier.landedTotal))+'</td><td>'+supplier.shipments+' perjalanan</td><td>'+effDays(supplier.deliveryDays)+'</td><td>'+esc(supplier.note||'—')+'</td></tr>').join('')||'<tr><td colspan="8" class="eff-muted">Belum ada data penyedia untuk dianalisis.</td></tr>';
  const effPickRows=goods.filter(g=>String(g.nama_barang||'').trim()).map((good,index)=>{const quote=efficiencyAnalysis.cheapestPerItem[index];return '<tr><td>'+(index+1)+'</td><td>'+esc(good.nama_barang||'—')+'</td><td>'+(quote?esc(quote.name):'Belum tersedia')+'</td><td class="eff-money">'+(quote?rp(quote.price):'—')+'</td><td>'+esc(good.volume??'—')+' '+esc(good.satuan??'')+'</td><td class="eff-money">'+(quote?rp(quote.subtotal):'—')+'</td></tr>'}).join('')||'<tr><td colspan="6" class="eff-muted">Belum ada rincian barang.</td></tr>';
  const effSingle=efficiencyAnalysis.bestSingle;
  const effMixed=efficiencyAnalysis.mixed;
  const effScenarioRows=[
    effSingle?'<tr><td><b>1 penyedia · cakupan referensi 100%</b><small>'+esc(effSingle.name)+'</small></td><td>1</td><td>'+effSingle.shipments+' perjalanan</td><td class="eff-money">'+rp(effSingle.productSubtotal)+'</td><td class="eff-money">'+effMoney(effSingle.shippingCost)+'</td><td class="eff-money">'+effMoney(effSingle.landedTotal)+'</td><td>'+effDays(effSingle.deliveryDays)+'</td></tr>':'',
    effMixed.complete?'<tr><td><b>Kombinasi harga terendah</b><small>'+effMixed.suppliers.map(x=>esc(x.name)).join(', ')+'</small></td><td>'+effMixed.supplierCount+'</td><td>'+effMixed.shipmentsTotal+' perjalanan</td><td class="eff-money">'+rp(effMixed.productSubtotal)+'</td><td class="eff-money">'+effMoney(effMixed.shippingCost)+'</td><td class="eff-money">'+effMoney(effMixed.landedTotal)+'</td><td>'+effDays(effMixed.deliveryDaysMax)+'</td></tr>':''
  ].filter(Boolean).join('')||'<tr><td colspan="7" class="eff-muted">Skenario belum dapat dihitung menyeluruh karena data harga atau spesifikasi belum lengkap.</td></tr>';
  const effGap=efficiencyAnalysis.comparisonReady&&efficiencyAnalysis.priceGapPercent!==null?'<p class="eff-gap">Selisih total biaya kandidat penyedia lengkap terhadap kombinasi harga terendah: <b>'+efficiencyAnalysis.priceGapPercent.toFixed(2).replace('.',',')+'%</b>. Ambang analisis yang digunakan: <b>'+efficiencyAnalysis.thresholdPercent.toFixed(2).replace('.',',')+'%</b>.</p>':'<p class="eff-gap">Selisih total biaya belum dapat dihitung karena masih ada estimasi ongkir yang belum diisi. Kolom kosong tidak diperlakukan sebagai Rp0.</p>';
  const effRecommendationClass=efficiencyAnalysis.recommendation.preferred==='single'?'eff-recommend-single':efficiencyAnalysis.recommendation.preferred==='mixed'?'eff-recommend-mixed':'eff-recommend-neutral';
  const automaticEfficiencyHtml='<section class="page automatic-efficiency-page"><div class="eff-kicker">ANALISIS KEPUTUSAN · BIAYA TOTAL & EFEKTIVITAS PELAKSANAAN</div><h2>ANALISIS EFISIENSI PENYEDIA</h2><p class="eff-lead">Analisis tidak berhenti pada harga satuan terendah. Sistem membandingkan cakupan barang, subtotal, estimasi ongkir, jumlah perjalanan/pengiriman, dan waktu pemenuhan berdasarkan data yang diinput.</p><div class="eff-facts"><div><span>BARANG</span><b>'+efficiencyAnalysis.goodsCount+'</b></div><div><span>PENYEDIA</span><b>'+efficiencyAnalysis.supplierCount+'</b></div><div><span>PENYEDIA LENGKAP</span><b>'+efficiencyAnalysis.completeSupplierCount+'</b></div><div><span>AMBANG INTERNAL</span><b>'+efficiencyAnalysis.thresholdPercent.toFixed(1).replace('.',',')+'%</b></div></div><h3>01 · PERBANDINGAN SKENARIO BIAYA TOTAL</h3><table class="eff-table"><thead><tr><th>Skenario</th><th>Jumlah penyedia</th><th>Pengiriman</th><th>Subtotal barang</th><th>Estimasi ongkir</th><th>Total estimasi</th><th>Waktu kirim</th></tr></thead><tbody>'+effScenarioRows+'</tbody></table>'+effGap+'<h3>02 · CAKUPAN, HARGA, DAN KESIAPAN SETIAP PENYEDIA</h3><table class="eff-table eff-supplier-table"><thead><tr><th>No.</th><th>Penyedia / cakupan barang</th><th>Subtotal barang tersedia</th><th>Estimasi ongkir</th><th>Total indikatif</th><th>Pengiriman</th><th>Waktu</th><th>Catatan</th></tr></thead><tbody>'+effSupplierRows+'</tbody></table><h3>03 · PEMETAAN HARGA TERENDAH PER BARANG</h3><table class="eff-table eff-pick-table"><thead><tr><th>No.</th><th>Barang</th><th>Penyedia termurah</th><th>Harga satuan</th><th>Volume</th><th>Subtotal</th></tr></thead><tbody>'+effPickRows+'</tbody></table><h3>04 · PEMBACAAN EFISIENSI DAN REKOMENDASI</h3><div class="eff-recommend '+effRecommendationClass+'"><div class="eff-recommend-label">HASIL PEMBACAAN SISTEM</div><b>'+esc(efficiencyAnalysis.recommendation.headline)+'</b><p>'+esc(efficiencyAnalysis.recommendation.text)+'</p></div><div class="eff-logic-grid"><article><b>Harga</b><p>Harga terendah per barang digunakan sebagai pembanding dasar. Total barang dihitung dari harga satuan dikalikan volume.</p></article><article><b>Kelengkapan</b><p>Cakupan penyedia dihitung dari jumlah barang yang memiliki referensi sesuai spesifikasi dan data harga yang dapat digunakan.</p></article><article><b>Pengiriman</b><p>Ongkir dan jumlah perjalanan dihitung satu kali per penyedia pada skenario. Untuk kombinasi beberapa penyedia, waktu kirim ditampilkan sebagai estimasi terlama (asumsi pengiriman berjalan paralel); jadwal aktual tetap perlu dikonfirmasi.</p></article><article><b>Ambang selisih</b><p>Ambang '+efficiencyAnalysis.thresholdPercent.toFixed(2).replace('.',',')+'% hanya parameter analisis internal untuk menandai selisih yang relatif dekat. Ini bukan batas kewajaran resmi atau ketentuan pemilihan penyedia.</p></article></div><div class="eff-final-note"><b>Catatan pertanggungjawaban:</b> hasil ini merupakan alat bantu analisis dan bahan pertimbangan. Tidak otomatis menetapkan pemenang atau penyedia yang harus dipilih. Cakupan referensi 100% hanya berarti tersedia referensi sesuai untuk seluruh jenis barang, bukan bukti stok atau kepastian kemampuan memasok. Keputusan tetap memerlukan konfirmasi ketersediaan, verifikasi kewajaran harga, kesesuaian spesifikasi, bukti ongkir, jadwal, serta pertimbangan Pejabat Pengadaan yang dapat dipertanggungjawabkan.</div></section>';
  const meta=[
    ['Nomor',((Array.isArray(r.hasil_reviu)&&r.hasil_reviu[0]?.nomor_berita_acara)||'—')],
    ['Tanggal',date(r.tanggal_reviu||d.tanggal_surat)],
    ['Nama Paket',d.nama_paket],
    ['OPD',d.nama_opd_snapshot],
    ['Alamat OPD',d.alamat_opd_snapshot],
    ['Kode RUP',d.kode_rup],
    ['Nilai HPS',rp(d.nilai_hps)]
  ].map(x=>'<tr><th>'+esc(x[0])+'</th><td class="meta-colon">:</td><td class="meta-value">'+esc(x[1])+'</td></tr>').join('');
  const extra=Array.isArray(r.hasil_reviu)?r.hasil_reviu:[];
  const recommendation=r.rekomendasi||'';
  const notes=r.catatan||'—';
  const evidenceCount=category=>supporting.filter(x=>x.kategori===category).length;
  const categoryStatusLabel=v=>({sesuai:'Sesuai',tidak_sesuai:'Tidak Sesuai',perlu_dilengkapi:'Perlu Dilengkapi',tidak_diperiksa:'Tidak Diperiksa'})[v]||'Belum diperiksa';
  const productReviewText=goods.length
    ?goods.map((g,i)=>{const refs=validVendors.filter(v=>vendorIndex(v)===i);const catalogCategoryLabel=getProviderCatalogCategory(refs,g.kategori_katalog||'Belum dicantumkan');const providerCards=refs.map((v,j)=>{const x=v.reference_detail||{};const status=({sesuai:'Sesuai',tidak_sesuai:'Tidak Sesuai',perlu_klarifikasi:'Perlu Klarifikasi'})[x.hasil_kategori_penyedia]||'Belum diperiksa';return '<article class="summary-provider-card"><div class="summary-provider-title">PENYEDIA '+(j+1)+' · '+esc(v.nama_penyedia||'—')+'</div><div><span>Kategori katalog INAPROC</span><b>'+esc(x.kategori_katalog_penyedia||'Belum dicantumkan')+'</b></div><div><span>Hasil pemeriksaan PPBJ</span><b>'+status+'</b></div><div><span>Catatan pemeriksaan</span><b>'+esc(x.catatan_kategori_penyedia||'Belum diisi')+'</b></div></article>';}).join('');return '<section class="summary-product-block"><h4>PRODUK '+(i+1)+' — '+esc(g.nama_barang||'Nama produk belum diisi')+'</h4><div class="summary-product-meta"><span>Kategori kebutuhan</span><b>'+esc(g.kategori_kebutuhan||'Belum dicantumkan')+'</b><span>Kategori pada katalog</span><b>'+esc(catalogCategoryLabel)+'</b><span>Hasil pemeriksaan produk</span><b>'+categoryStatusLabel(g.hasil_kategori)+'</b></div><div class="summary-provider-grid">'+(providerCards||'<div class="summary-provider-card">Belum ada referensi penyedia untuk produk ini.</div>')+'</div></section>';}).join('')
    :'Data produk belum tersedia.';
  const priceReviewText=validVendors.length
    ?'<ol class="summary-list">'+validVendors.map((v,i)=>{const x=v.reference_detail||{};return '<li><b>'+esc(v.nama_penyedia||'Penyedia '+(i+1))+'</b><ul class="summary-sublist"><li><span>Produk</span><strong>'+esc(goods[vendorIndex(v)]?.nama_barang||'—')+'</strong></li><li><span>Harga referensi</span><strong>'+rp(x.harga_satuan)+'</strong></li><li><span>Lokasi</span><strong>'+esc(x.lokasi||'Belum dicantumkan')+'</strong></li><li><span>Tautan katalog</span><strong class="summary-link">'+(x.link_produk?'<a href="'+esc(x.link_produk)+'">'+esc(x.link_produk)+'</a>':'Belum dicantumkan')+'</strong></li></ul></li>'}).join('')+'</ol>'
    :'Referensi harga belum dicatat.';
  const providerReviewText=validVendors.length
    ?'<ol class="summary-list">'+validVendors.map((v,i)=>{const x=v.reference_detail||{};return '<li><b>'+esc(v.nama_penyedia||'Penyedia '+(i+1))+'</b><ul class="summary-sublist"><li><span>Lokasi/domisili</span><strong>'+esc(x.lokasi||'Belum dicantumkan')+'</strong></li><li><span>Prioritas produk</span><strong>'+esc(x.prioritas||'Belum diverifikasi')+'</strong></li><li><span>Status/kategori produk</span><strong>'+esc(x.jenis_produk||'Belum diverifikasi')+'</strong></li></ul></li>'}).join('')+'</ol>'
    :'Data penyedia belum dicatat.';
  const evidenceLabels=['Bukti Reviu - Daftar Hitam','Bukti Reviu - SIKaP','Bukti Reviu - Pendokumentasian','Review - Pencarian Kategori INAPROC','Review - Pemeriksaan KBLI Penyedia','Review - Kesesuaian Produk','Review - Referensi Harga','Review - Pemeriksaan Penyedia','Review - Bukti E-Purchasing'];
  const evidenceReviewText='<ul class="evidence-list">'+evidenceLabels.map(k=>{const found=supporting.filter(x=>x.kategori===k);return '<li><span>'+esc(k.replace(/^Bukti Reviu - /,'').replace(/^Review - /,''))+'</span><strong>'+(found.length?found.length+' file terlampir':'Belum ada lampiran')+'</strong>'+(found.length?'<small>'+found.map(x=>esc(x.nama_file||'Lampiran')).join('; ')+'</small>':'')+'</li>'}).join('')+'</ul>';
  const providerChecksHtml='<table class="provider-check-table"><thead><tr><th>No.</th><th>Hal-hal pemeriksaan</th><th>Catatan / hasil pemeriksaan</th></tr></thead><tbody><tr><td>1</td><td><b>Status Daftar Hitam Penyedia</b></td><td>'+checkText(checks.daftar_hitam,supporting.some(x=>x.kategori==='Bukti Reviu - Daftar Hitam')?'Bukti tangkapan layar pemeriksaan terlampir.':null)+'</td></tr><tr><td>2</td><td><b>Verifikasi data kualifikasi Pelaku Usaha pada SIKaP</b></td><td>'+checkText(checks.sikap,supporting.some(x=>x.kategori==='Bukti Reviu - SIKaP')?'Bukti tangkapan layar verifikasi terlampir.':null)+'</td></tr><tr><td>3</td><td><b>Pendokumentasian</b></td><td>'+checkText(checks.pendokumentasian,supporting.some(x=>x.kategori==='Bukti Reviu - Pendokumentasian')?'Dokumentasi gambar terlampir.':null)+'</td></tr><tr><td>4</td><td><b>Lain-lain</b></td><td>'+checkText(checks.lain_lain)+'</td></tr></tbody></table><p class="small-note">Hasil Daftar Hitam dan verifikasi SIKaP wajib berdasarkan bukti pemeriksaan aktual.</p>';
  const summaryCard=(n,title,body,extra='')=>'<article class="summary-card"><div class="summary-card-head"><span class="summary-number">'+n+'</span><b>'+title+'</b></div><div class="summary-card-body">'+body+(extra?'<p class="summary-guidance">'+extra+'</p>':'')+'</div></article>';
  const statusLabel=v=>({sesuai:'Sesuai',tidak_sesuai:'Tidak Sesuai',perlu_klarifikasi:'Perlu Klarifikasi',perlu_dilengkapi:'Perlu Dilengkapi',tidak_diperiksa:'Tidak Diperiksa',belum_diperiksa:'Belum Diperiksa'})[String(v||'').toLowerCase()]||'Belum Diperiksa';
  const isUnresolved=v=>String(v||'').toLowerCase()!=='sesuai';
  const productCounts={total:goods.length,sesuai:0,tidak:0,belum:0};
  goods.forEach(g=>{const s=String(g.hasil_kategori||'').toLowerCase();if(s==='sesuai')productCounts.sesuai++;else if(s==='tidak_sesuai')productCounts.tidak++;else productCounts.belum++;});
  const providerCounts={total:validVendors.length,sesuai:0,tidak:0,belum:0};
  validVendors.forEach(v=>{const s=String(v.reference_detail?.hasil_kategori_penyedia||'').toLowerCase();if(s==='sesuai')providerCounts.sesuai++;else if(s==='tidak_sesuai')providerCounts.tidak++;else providerCounts.belum++;});
  const reviewAspects=Array.isArray(checks.items)?checks.items:[];
  const reviewCounts={total:reviewAspects.length,sesuai:0,tidak:0,belum:0};
  reviewAspects.forEach(x=>{const s=String(x.status||'').toLowerCase();if(s==='sesuai')reviewCounts.sesuai++;else if(s==='tidak_sesuai')reviewCounts.tidak++;else reviewCounts.belum++;});
  const findings=[];
  goods.forEach(g=>{if(isUnresolved(g.hasil_kategori))findings.push({title:'Produk: '+(g.nama_barang||'Belum diberi nama'),status:statusLabel(g.hasil_kategori),note:g.catatan_kategori||g.keterangan||''});});
  validVendors.forEach(v=>{const x=v.reference_detail||{};if(isUnresolved(x.hasil_kategori_penyedia))findings.push({title:'Penyedia: '+(v.nama_penyedia||'Belum diberi nama'),status:statusLabel(x.hasil_kategori_penyedia),note:x.catatan_kategori_penyedia||''});});
  reviewAspects.forEach(x=>{if(isUnresolved(x.status))findings.push({title:x.judul||'Aspek pemeriksaan',status:statusLabel(x.status),note:x.catatan||''});});
  const shortText=(v,max=135)=>{const t=String(v||'').replace(/\s+/g,' ').trim();return t.length>max?t.slice(0,max-1).trim()+'…':t;};
  const findingHtml=findings.length
    ?'<ul class="executive-findings">'+findings.slice(0,6).map(x=>'<li><b>'+esc(x.title)+'</b><span>'+esc(x.status)+'</span>'+(x.note?'<p>'+esc(shortText(x.note,105))+'</p>':'')+'</li>').join('')+'</ul>'+(findings.length>6?'<p class="executive-more">+'+(findings.length-6)+' temuan lainnya tercantum pada rincian pemeriksaan.</p>':'')
    :'<p class="executive-clear">Tidak terdapat temuan yang ditandai perlu tindak lanjut pada data yang diinput. Pastikan seluruh pemeriksaan dan bukti telah diverifikasi.</p>';
  const reviewStatusCells=reviewAspects.length
    ?'<div class="executive-aspects">'+reviewAspects.slice(0,4).map(x=>'<div><b>'+esc(x.judul||'Aspek pemeriksaan')+'</b><span>'+esc(statusLabel(x.status))+'</span></div>').join('')+'</div>'
    :'<p class="executive-muted">Aspek pemeriksaan belum diisi.</p>';
  const totalEvidence=supporting.length;
  const hasOutstanding=findings.length>0||goods.length===0||validVendors.length===0||reviewAspects.length===0;
  const defaultRecommendation=hasOutstanding
    ?'Masih terdapat aspek yang perlu dilengkapi, diklarifikasi, atau diverifikasi. Tindak lanjuti setiap temuan dan pastikan bukti pendukung tersedia sebelum proses pengadaan dilanjutkan.'
    :'Berdasarkan data yang dicatat, hasil pemeriksaan dapat menjadi bahan pertimbangan untuk tahapan pengadaan berikutnya setelah seluruh bukti dan persyaratan diverifikasi.';
  const finalRecommendation=String(recommendation||'').trim()||defaultRecommendation;
  const summaryMetric=(label,value,detail)=>'<div class="executive-metric"><span>'+label+'</span><b>'+value+'</b><small>'+detail+'</small></div>';
  const fourPartReviewHtml='<section class="page review-summary-page executive-review-summary"><div class="summary-kicker">DOKUMEN HASIL PEMERIKSAAN · PEJABAT PENGADAAN</div><h2 class="summary-title">RINGKASAN HASIL REVIU</h2><p class="summary-lead">Ringkasan status pemeriksaan berdasarkan data paket dan bukti pendukung yang diinput.</p><div class="summary-identity"><div><span>PAKET PENGADAAN</span><b>'+esc(d.nama_paket||'—')+'</b></div><div><span>PERANGKAT DAERAH</span><b>'+esc(d.nama_opd_snapshot||'—')+'</b></div><div><span>KODE RUP</span><b>'+esc(d.kode_rup||'—')+'</b></div></div><div class="executive-section"><h3>01 · REKAPITULASI PEMERIKSAAN</h3><div class="executive-metrics">'+summaryMetric('Produk',productCounts.total,productCounts.sesuai+' sesuai · '+productCounts.tidak+' tidak sesuai · '+productCounts.belum+' belum tuntas')+summaryMetric('Penyedia',providerCounts.total,providerCounts.sesuai+' sesuai · '+providerCounts.tidak+' tidak sesuai · '+providerCounts.belum+' belum tuntas')+summaryMetric('Aspek reviu',reviewCounts.total,reviewCounts.sesuai+' sesuai · '+reviewCounts.tidak+' tidak sesuai · '+reviewCounts.belum+' belum tuntas')+summaryMetric('Dokumen bukti',totalEvidence,'file/lampiran tercatat')+'</div></div><div class="executive-section"><h3>02 · STATUS ASPEK REVIU</h3>'+reviewStatusCells+'</div><div class="executive-section"><h3>03 · TEMUAN YANG MEMERLUKAN TINDAK LANJUT</h3>'+findingHtml+'</div><div class="executive-conclusion"><h3>04 · KESIMPULAN DAN REKOMENDASI</h3><p>'+esc(finalRecommendation)+'</p>'+(notes&&notes!=='—'?'<p class="executive-note"><b>Catatan PPBJ:</b> '+esc(shortText(notes,260))+'</p>':'')+'<small>Ringkasan ini merupakan ikhtisar data yang diinput. Penetapan hasil akhir tetap berdasarkan pemeriksaan dan verifikasi bukti yang sebenarnya.</small></div><div class="summary-signatures sign">'+signatureBlock('PPK')+ppbjSignature+'</div></section>';
  const reviewImageFiles=supporting.filter(x=>x.signed_url&&(/^image\//i.test(x.mime_type||'')||/\.(jpe?g|png|webp)$/i.test(x.nama_file||'')));
  const reviewAttachmentPages=[];
  reviewImageFiles.forEach((x,i)=>{
    const caption=esc(x.nama_file||'Lampiran '+(i+1));
    const category=esc(x.kategori||'Dokumen pendukung');
    reviewAttachmentPages.push('<section class="page attachment-page review-evidence-page"><h2 class="doc-title">LAMPIRAN DOKUMEN REVIU</h2><div class="review-attachment-card"><div class="review-attachment-caption"><b>'+category+'</b><span>'+caption+'</span></div><div class="review-attachment"><img src="'+esc(x.signed_url)+'" alt="'+caption+'"></div></div></section>');
  });
  const reviewAttachmentsHtml=reviewAttachmentPages.join('');
  return '<!doctype html><html><head><meta charset="utf-8"><title>Berita Acara Reviu '+esc(d.nama_paket)+'</title><style>@page{size:A4 portrait;margin:15mm 15mm 18mm 20mm}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#17243a}body{font-family:"Cambria",serif;font-size:10.5pt;line-height:1.2}.page{width:auto;min-height:0;margin:0;padding:0;page-break-after:always;break-after:page;position:relative;background:#fff;overflow:visible}.page:last-child{page-break-after:auto;break-after:auto}.doc-title{text-align:center;font-size:14pt;line-height:1.25;font-weight:bold;color:#17365d;margin:0 0 7mm}.meta{width:100%;border-collapse:collapse;margin:0 0 5mm;font-size:10.5pt}.meta th,.meta td{border:0;padding:1.2mm 1mm;text-align:left;vertical-align:top}.meta th{width:31%;font-weight:normal}.meta .meta-colon{width:4mm;text-align:center;padding-left:0;padding-right:0}.meta .meta-value{width:auto;text-align:left;overflow-wrap:anywhere;word-break:normal}.data-table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:8.7pt;line-height:1.08;margin:1.5mm 0 2mm}.data-table th,.data-table td{border:1px solid #52647a;padding:1mm 1.1mm;line-height:1.08;vertical-align:top;overflow-wrap:anywhere;word-break:normal}.page:first-child>.data-table{margin-top:1mm;margin-bottom:2mm}.page:first-child>.data-table tbody tr{break-inside:avoid!important;page-break-inside:avoid!important}.page:first-child>h3,.page:first-child>h3+p{break-inside:avoid;page-break-inside:avoid}.page:first-child>.data-table thead{display:table-header-group}.data-table thead th{background:#17365d;color:#fff;text-align:center;font-weight:bold}.data-table .section-row th{background:#dce6f1;color:#17365d;text-align:left;font-weight:bold}.data-table tfoot th{background:#eaf0f6}.center{text-align:center}.muted{color:#52647a}.product-photo{margin:2mm auto 0;text-align:left}.product-photo img{display:block;max-width:68mm;max-height:48mm;object-fit:contain;object-position:left center}.work-photo{margin:1mm 0;line-height:0}.work-photo img{display:block;width:auto;max-width:22mm;max-height:14mm;object-fit:contain;object-position:left center}.product-work-photo img{max-width:70mm;max-height:55mm}.work-table{font-size:8pt;table-layout:fixed;border-collapse:collapse}.work-table th,.work-table td{padding:1.5mm 1.2mm;vertical-align:top;overflow-wrap:anywhere}.work-table tbody tr{break-inside:avoid;page-break-inside:avoid}.work-table .amount-cell{white-space:nowrap;font-size:7.5pt}\n.work-page{font-family:Arial,sans-serif;color:#203449;padding:0!important}.work-page .doc-title{font-size:16pt;color:#163c62;border-bottom:2px solid #c69a48;padding-bottom:3mm;margin-bottom:4mm;text-align:left}.work-page>p{font-size:11pt;margin:0 0 4mm;padding:3mm 4mm;background:#edf4fb;border-left:3px solid #2d6b9a;border-radius:1.5mm}.work-page .meta{font-size:9.5pt;margin-bottom:4mm}.work-page .meta th{width:34%;color:#63768b;font-weight:600}.work-page .meta td{padding:1.4mm 1.5mm}.work-page .product-work-photo img{max-width:78mm;max-height:58mm;margin:2mm 0}.reference-section{margin-top:5mm}.reference-section>h3{font:800 10.5pt Arial,sans-serif;color:#173e63;background:#eaf2f9;padding:3mm 4mm;border-left:3px solid #c69a48;border-radius:1.5mm;margin:0 0 3mm}.reference-card{border:1px solid #d7e2ec;border-radius:2mm;margin:0 0 3mm;overflow:hidden;break-inside:avoid;page-break-inside:avoid;background:#fff}.reference-card-title{display:flex;align-items:center;gap:2.5mm;padding:2.5mm 3mm;background:#f2f6fa;border-bottom:1px solid #dce5ee;color:#1b4166;font-size:9.5pt}.reference-number{display:inline-flex;width:7mm;height:7mm;flex:0 0 7mm;align-items:center;justify-content:center;background:#1b4166;color:#fff;border-radius:50%;font:700 8pt Arial}.reference-card-body{padding:3mm}.reference-detail-grid{display:grid;grid-template-columns:1fr 1fr;gap:2mm 4mm}.ref-detail{min-width:0;border-bottom:1px solid #edf1f5;padding:1mm 0}.ref-detail span,.reference-link>span{display:block;font-size:7.5pt;color:#708195;margin-bottom:.8mm}.ref-detail strong{display:block;font-size:9pt;color:#263d54;font-weight:600;overflow-wrap:anywhere}.ref-detail .reference-price{font-size:10pt;color:#176344;font-weight:800}.ref-category-note{margin:2.5mm 0;padding:2.5mm;background:#f7f9fc;border-left:2px solid #c69a48;font-size:8pt;line-height:1.35;overflow-wrap:anywhere}.ref-category-note p{margin:1mm 0 0}.reference-link{margin-top:2.5mm;padding-top:2mm;border-top:1px dashed #d8e2ec}.reference-link a{display:block;font-size:8pt;color:#245f91;overflow-wrap:anywhere;word-break:break-word;text-decoration:underline}.reference-photo{margin:2mm 0 0}.reference-photo img{max-width:65mm;max-height:42mm;object-fit:contain}.reference-summary{display:grid;grid-template-columns:1fr 1fr;gap:3mm;margin:3mm 0 0;padding:3mm;background:#f5f8fb;border:1px solid #d7e2ec;border-left:3px solid #c69a48;border-radius:2mm;break-inside:avoid}.reference-summary span{display:block;font-size:7.5pt;color:#718196;margin-bottom:1mm}.reference-summary strong{font-size:10pt;color:#173e63}.empty-reference{padding:4mm;background:#f7f9fb;border:1px dashed #b8c9d9;border-radius:2mm;color:#64788c}.work-table td:nth-child(1),.work-table th:nth-child(1){width:5%;text-align:center}.work-table td:nth-child(2),.work-table th:nth-child(2){width:17%}.work-table td:nth-child(3),.work-table th:nth-child(3){width:11%}.work-table td:nth-child(4),.work-table th:nth-child(4){width:13%}.work-table td:nth-child(5),.work-table th:nth-child(5){width:10%}.work-table td:nth-child(6),.work-table th:nth-child(6){width:25%}.work-table td:nth-child(7),.work-table th:nth-child(7){width:19%}.sign{display:grid;grid-template-columns:1fr 1fr;direction:ltr;justify-content:stretch;align-items:start;column-gap:18mm;text-align:center;margin:5mm 0 0;break-inside:avoid;page-break-inside:avoid}.sign .ppk-signature-cell{grid-column:1;grid-row:1}.sign .ppbj-signature-cell{grid-column:2;grid-row:1}.signature-cell{width:100%;min-width:0;font-size:10.5pt;line-height:1.15}.signature-missing{font-size:8pt;color:#64748b;font-style:italic}.signature-role{min-height:5mm}.signature-space{width:44mm;height:15mm;margin:0 auto;display:flex;align-items:center;justify-content:center;overflow:hidden}.signature-space img{display:block!important;width:42mm!important;height:12mm!important;max-width:none!important;max-height:none!important;object-fit:contain!important;object-position:center;margin:0 auto}.signature-space.ppk-stamped{position:relative;width:44mm;height:15mm;overflow:visible}.signature-space.ppk-stamped img.signature-ink{position:relative;z-index:2;width:42mm!important;height:12mm!important;object-fit:contain!important}.signature-space.ppk-stamped img.official-stamp{position:absolute!important;z-index:5;left:50%;top:100%;transform:translate(-50%,-50%) rotate(-5deg);width:40mm!important;height:40mm!important;max-width:none!important;max-height:none!important;object-fit:contain!important;opacity:.72;mix-blend-mode:multiply;filter:saturate(1.2) contrast(1.08);pointer-events:none}.signature-space img.ppbj-signature{width:42mm!important;height:12mm!important;object-fit:contain!important}.review-summary-page{font-family:"Cambria",serif;color:#1d2b3d;padding:0 0 1mm!important;page-break-inside:auto;break-inside:auto}\n.summary-kicker{font:800 8pt Arial,sans-serif;letter-spacing:1.25px;color:#64758a;margin:0 0 2mm}\n.summary-title{font:800 17pt Arial,sans-serif;letter-spacing:.15px;color:#17365d;text-align:left;margin:0 0 1.5mm}\n.summary-lead{font-size:9.5pt;color:#5d6d7e;margin:0 0 4mm;line-height:1.35}\n.summary-identity{display:grid;grid-template-columns:1fr 1fr;gap:2mm 4mm;padding:3mm 3.5mm;margin:0 0 4mm;background:#f2f6fa;border:1px solid #d7e1eb;border-left:3px solid #c89b45;border-radius:2mm}\n.summary-identity>div{min-width:0}.summary-identity>div:first-child{grid-column:1/-1}\n.summary-identity span{display:block;font:700 7pt Arial,sans-serif;letter-spacing:.65px;color:#718196;margin-bottom:1mm}\n.summary-identity b{display:block;font-size:9pt;line-height:1.3;color:#203c59;overflow-wrap:anywhere}\n.summary-section-label{font:800 8pt Arial,sans-serif;letter-spacing:1px;color:#17365d;margin:0 0 2mm}\n.summary-cards{display:grid;grid-template-columns:1fr 1fr;gap:2.5mm;margin:0 0 3mm;align-items:start}\n.summary-card{min-width:0;border:1px solid #d6e0ea;border-radius:2mm;background:#fff;overflow:hidden;break-inside:avoid;page-break-inside:avoid}\n.summary-card-head{display:flex;align-items:center;gap:2mm;padding:2mm 2.5mm;background:#edf3f8;border-bottom:1px solid #d6e0ea;color:#17365d;font:800 9pt Arial,sans-serif;line-height:1.2}\n.summary-number{display:inline-flex;align-items:center;justify-content:center;flex:0 0 7mm;width:7mm;height:7mm;border-radius:50%;background:#17365d;color:#fff;font:800 7.5pt Arial,sans-serif}\n.summary-card-body{padding:2.2mm 2.5mm;font-size:8.2pt;line-height:1.3;color:#293b4e;overflow-wrap:anywhere}\n.summary-list{margin:0;padding-left:4.5mm}.summary-list>li{padding:0 0 1.7mm 0;margin:0 0 1.5mm;border-bottom:1px solid #edf1f5}.summary-list>li:last-child{padding-bottom:0;margin-bottom:0;border-bottom:0}\n.summary-list>li>b{display:block;color:#183b5d;font-size:8.3pt;margin-bottom:1mm}\n.summary-sublist{list-style:none;padding:0;margin:0 0 0 1mm}.summary-sublist li{display:grid;grid-template-columns:36% 1fr;gap:1.5mm;padding:.45mm 0}\n.summary-sublist li span{color:#6b7c8e}.summary-sublist li strong{font-weight:600;color:#273b50;overflow-wrap:anywhere}\n.summary-sublist .status-sesuai{color:#176344}.summary-sublist .status-tidak_sesuai{color:#a12d2d}.summary-sublist .status-perlu_dilengkapi{color:#9a6715}\n.summary-link{font-size:7.2pt}.summary-link a{color:#245b86;text-decoration:underline;overflow-wrap:anywhere}\n.evidence-list{list-style:none;padding:0;margin:0}.evidence-list li{display:grid;grid-template-columns:1fr auto;gap:1mm 2mm;padding:1mm 0;border-bottom:1px solid #edf1f5}.evidence-list li:last-child{border-bottom:0}\n.evidence-list li span{font-weight:600;color:#33485e}.evidence-list li strong{font-size:7.6pt;color:#52677e;text-align:right}.evidence-list li small{grid-column:1/-1;color:#718196;font-size:7pt;overflow-wrap:anywhere}\n.summary-guidance{margin:2mm 0 0;padding:1.5mm 0 0;border-top:1px dashed #d8e1ea;color:#718196;font-size:7.4pt;line-height:1.25}\n.summary-closing{margin:2mm 0 0;padding:3mm 3.5mm;border:1px solid #cbd8e5;border-left:3px solid #c89b45;border-radius:2mm;background:#f7f9fc;break-inside:avoid;page-break-inside:avoid}\n.summary-closing-title{font:800 10pt Arial,sans-serif;letter-spacing:.35px;color:#17365d;margin:0 0 1.5mm}\n.summary-recommendation{font-size:9pt;line-height:1.35;font-weight:600;color:#203b56;margin:0}\n.summary-notes{font-size:8pt;line-height:1.3;color:#53677b;margin:1.5mm 0 0}\n.summary-disclaimer{font-size:7.4pt;line-height:1.25;color:#748396;margin:2mm 0 0;padding-top:1.5mm;border-top:1px solid #e0e7ee}\n.summary-signatures{margin:4mm 0 0!important;column-gap:12mm!important;break-inside:avoid!important;page-break-inside:avoid!important}\n.summary-signatures .signature-role{min-height:7mm;font:700 8pt Arial,sans-serif;line-height:1.2;color:#344b63}\n.summary-signatures .signature-cell{font-size:8.5pt}\n.summary-signatures .signature-space{height:18mm}\n/* Compact, balanced review print layout */\n.work-page{padding:7mm 8mm 7mm!important;font-size:8.2pt!important}.work-page .doc-title{font-size:12.5pt!important;padding-bottom:1.5mm!important;margin-bottom:2mm!important}.work-page>p{font-size:8.5pt!important;margin:0 0 2mm!important;padding:1.5mm 2mm!important}.work-page .meta{font-size:7.6pt!important;margin-bottom:2mm!important}.work-page .meta th{width:28%!important}.work-page .meta td{padding:.65mm 1mm!important;line-height:1.16!important}.work-page .product-work-photo img{max-width:36mm!important;max-height:25mm!important}.reference-section{margin-top:2mm!important}.reference-section>h3{font-size:8.5pt!important;padding:1.5mm 2mm!important;margin:0 0 1.5mm!important}.reference-section{display:block!important}.reference-card{display:inline-block!important;vertical-align:top!important;width:calc(50% - 1.5mm)!important;margin:0 1mm 1.5mm 0!important;break-inside:avoid!important;page-break-inside:avoid!important}.reference-card:nth-of-type(2n){margin-right:0!important}.reference-card-title{font-size:8pt!important;padding:1.2mm 1.6mm!important;gap:1.2mm!important}.reference-number{width:5mm!important;height:5mm!important;flex-basis:5mm!important;font-size:7pt!important}.reference-card-body{padding:1.5mm!important}.reference-detail-grid{gap:1mm 2mm!important}.ref-detail{padding:.4mm 0!important}.ref-detail span,.reference-link>span{font-size:6.3pt!important;margin-bottom:.3mm!important}.ref-detail strong{font-size:7.2pt!important;line-height:1.12!important}.ref-detail .reference-price{font-size:8pt!important}.ref-category-note{margin:1mm 0!important;padding:1mm!important;font-size:6.7pt!important;line-height:1.15!important}.ref-category-note p{margin:.5mm 0!important}.reference-photo{margin:1mm 0!important}.reference-photo img{max-width:100%!important;max-height:28mm!important;object-fit:contain!important}.reference-link{margin-top:1mm!important;padding-top:.8mm!important;font-size:6.4pt!important;line-height:1.1!important;overflow-wrap:anywhere!important}.reference-summary{margin:1.5mm 0 0!important;gap:1.5mm!important}.reference-summary>div{padding:1.5mm!important}.reference-summary span{font-size:6.5pt!important}.reference-summary strong{font-size:8pt!important}.work-page .small-note{font-size:6.8pt!important;line-height:1.15!important;margin-top:1.5mm!important}@media print{@page{size:A4 portrait;margin:7mm!important}.page.work-page{width:auto!important;min-height:0!important;margin:0!important;padding:0 1mm 2mm!important}.reference-card{width:calc(50% - 1.5mm)!important}.work-page .meta,.work-page .reference-card,.reference-summary{break-inside:avoid!important;page-break-inside:avoid!important}}@media screen{.page.work-page{max-width:194mm!important;margin:8mm auto!important;padding:7mm 8mm!important}.reference-card{width:calc(50% - 1.5mm)!important}}\n@media(max-width:700px){.summary-cards{grid-template-columns:1fr}.summary-identity{grid-template-columns:1fr}.summary-identity>div:first-child{grid-column:auto}}\n.review-evidence-page{break-inside:avoid;page-break-inside:avoid}.review-attachment-card{break-inside:avoid;page-break-inside:avoid;border:1px solid #cbd5e1;padding:3mm;width:100%}.review-attachment-caption{display:flex;flex-direction:column;gap:1.5mm;margin:0 0 3mm;padding:0 0 2mm;border-bottom:1px solid #cbd5e1;font-size:10pt;overflow-wrap:anywhere}.review-attachment-caption span{font-size:9pt;color:#334155}.review-attachment{height:220mm;display:flex;align-items:center;justify-content:center;overflow:hidden}.review-attachment img{display:block;max-width:100%;max-height:216mm;width:auto;height:auto;object-fit:contain;object-position:center}.attachment-page{page-break-after:always;break-after:page}.attachment-page:last-child{page-break-after:auto;break-after:auto}.small-note{font-size:9pt}.avoid-break{break-inside:avoid}h3{font-size:11pt;color:#17365d;margin:5mm 0 2mm}@media screen{body{background:#e8ebef}.page{margin:10mm auto;box-shadow:0 2px 12px #0002}}@media print{html,body{width:auto!important;margin:0!important;padding:0!important;background:#fff!important}body{overflow:visible!important}.page{width:auto!important;min-height:0!important;margin:0!important;padding:0!important;box-shadow:none!important;overflow:visible!important}.data-table{break-inside:auto;page-break-inside:auto}.data-table thead{display:table-header-group}.data-table tfoot{display:table-row-group}.data-table tr{break-inside:avoid!important;page-break-inside:avoid!important}.section-row{break-after:avoid;page-break-after:avoid}h2,h3,p{orphans:3;widows:3}}/* Print pagination and side-by-side review references */ .reference-card-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3mm;align-items:start} .reference-card-grid .reference-card{min-width:0;margin:0;break-inside:avoid!important;page-break-inside:avoid!important} .reference-card-grid .reference-card-title{font-size:8.2pt;padding:2mm} .reference-card-grid .reference-card-body{padding:2mm} .reference-card-grid .reference-detail-grid{grid-template-columns:1fr;gap:1mm} .reference-card-grid .ref-detail strong{font-size:7.7pt;line-height:1.2} .reference-card-grid .ref-category-review{break-inside:avoid;page-break-inside:avoid} .work-page>.doc-title,.work-page>p{break-after:avoid!important;page-break-after:avoid!important} .work-page .reference-section>h3{break-after:avoid!important;page-break-after:avoid!important} .work-page .reference-card-grid{break-inside:auto;page-break-inside:auto} .work-page .reference-summary,.work-page>.small-note{break-inside:avoid;page-break-inside:avoid} .review-summary-page .summary-kicker,.review-summary-page .summary-title,.review-summary-page .summary-lead,.review-summary-page .summary-identity,.review-summary-page>.summary-section-label{break-after:avoid!important;page-break-after:avoid!important} .review-summary-page .summary-cards{break-before:avoid!important;page-break-before:avoid!important;align-items:start} .review-summary-page .summary-card{break-inside:auto!important;page-break-inside:auto!important} .review-summary-page .summary-card-head{break-after:avoid;page-break-after:avoid} .summary-first-card{break-inside:auto!important;page-break-inside:auto!important;margin:0 0 2.5mm}.summary-first-card .summary-section-label{margin-bottom:2mm} @media print{.reference-card-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.work-page .reference-card-grid .reference-card{break-inside:avoid!important;page-break-inside:avoid!important}.review-summary-page .summary-card{break-inside:avoid!important;page-break-inside:avoid!important}} '+`/* Premium Word-like A4 worksheet: final overrides */
.premium-work-page{width:188mm!important;height:276mm!important;min-height:276mm!important;max-height:276mm!important;padding:1.5mm!important;gap:2mm!important;overflow:hidden!important;background:#fff!important;color:#142b45!important}
.premium-work-top{border-bottom:1mm solid #c69b45!important;padding:0 0 2mm!important;margin:0!important}
.premium-work-top h2{font-size:15pt!important;letter-spacing:0!important;color:#12345a!important}
.premium-product-index{background:#12345a!important;border-radius:1.5mm!important}
.premium-product-name{font-size:11pt!important;margin:0!important;color:#12345a!important}
.premium-package-line{font-size:6.4pt!important;padding:0 0 1.5mm!important}
.premium-product-layout{display:grid!important;grid-template-columns:minmax(0,1fr) 38mm!important;gap:2.5mm!important;padding:2mm!important;border:.35mm solid #c9d6e5!important;border-radius:2.5mm!important;background:#f8fafd!important}
.premium-product-data{min-width:0!important}
.premium-section-title{color:#123b65!important;border-bottom:.35mm solid #d3a64c!important;font-size:7.2pt!important;margin-bottom:1mm!important}
.premium-facts{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:.8mm 2mm!important}
.premium-facts>div{grid-template-columns:24mm 2mm minmax(0,1fr)!important;padding:.8mm 0!important;border-bottom:.2mm solid #e0e7ef!important}
.premium-facts small{font-size:5.7pt!important;color:#52677f!important}
.premium-facts b{font-size:6.2pt!important;line-height:1.15!important}
.premium-product-image{min-height:35mm!important;border:.3mm solid #d5dfeb!important;border-radius:2mm!important;background:#fff!important}
.premium-product-image img{max-height:43mm!important}
.premium-product-note{display:grid!important;grid-template-columns:37mm minmax(0,1fr)!important;gap:2mm!important;align-items:center!important;padding:1.8mm 2.5mm!important;border:.3mm solid #cbd9e9!important;border-left:1mm solid #d2a64c!important;border-radius:2mm!important;background:#f2f6fc!important}
.premium-product-note strong{font-size:6.2pt!important;color:#123b65!important}
.premium-product-note p{margin:0!important;font-size:6.2pt!important;line-height:1.2!important;color:#263b52!important}
.premium-reference-heading{margin:0!important}
.premium-provider-grid-wrap{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:2mm!important;align-items:stretch!important}
.premium-provider{border:.4mm solid #cbd8e7!important;border-radius:2.3mm!important;background:#fff!important;box-shadow:none!important}
.premium-provider>header{grid-template-columns:7mm minmax(0,1fr) auto!important;background:#edf3fa!important;border-bottom:.3mm solid #d5dfeb!important;padding:1.7mm 2mm!important}
.premium-provider>header span{background:#e2b74e!important;color:#142b45!important}
.premium-provider>header b{font-size:7pt!important;color:#12345a!important}
.premium-provider>header strong{background:#12345a!important;color:#fff!important;border-radius:1.5mm!important;padding:1.2mm 1.6mm!important;font-size:6.8pt!important}
.premium-provider-grid{grid-template-columns:1fr!important;padding:1.5mm 2mm!important;gap:0!important}
.premium-provider-grid>div{grid-template-columns:25mm 2mm minmax(0,1fr)!important;padding:.8mm 0!important;border-bottom:.2mm solid #e8edf3!important}
.premium-provider-grid small{font-size:5.6pt!important;color:#586d84!important}
.premium-provider-grid b{font-size:6pt!important;line-height:1.15!important;color:#1c3046!important}
.premium-provider-note{margin:0 1.8mm 1.2mm!important;padding:1.2mm 1.5mm!important;border-left:1mm solid #d2a64c!important;border-radius:1.2mm!important;background:#fff7e7!important}
.premium-provider-note p{font-size:5.7pt!important;line-height:1.15!important}
.premium-provider-photo{padding:0 2mm 1mm!important}
.premium-provider-photo img{max-height:15mm!important;max-width:100%!important;object-fit:contain!important}
.premium-provider-link{padding:1mm 0!important;font-size:5.2pt!important}
.premium-price-summary{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:1.5mm!important;margin-top:auto!important;padding:2mm!important;border:.35mm solid #cbd8e7!important;border-left:1mm solid #d2a64c!important;background:#edf3fa!important}
.premium-price-summary>div{padding:0 1.5mm!important;border-right:.25mm solid #d2a64c!important}
.premium-price-summary>div:last-child{border:0!important}
.premium-price-summary small{font-size:5.6pt!important}
.premium-price-summary b{font-size:8.5pt!important;color:#12345a!important}
.premium-work-foot{margin:0!important;padding:1.5mm 2mm!important;border:.3mm solid #d5dfeb!important;border-radius:2mm!important;background:#f5f8fc!important;font-size:5.8pt!important;line-height:1.15!important}
@media print{.premium-work-page{break-after:page!important;page-break-after:always!important}.premium-provider,.premium-product-layout,.premium-product-note,.premium-price-summary{break-inside:avoid!important;page-break-inside:avoid!important}}

/* V5 — targeted CSS for buildReviewHtml worksheet (not the Surat Pesanan print window) */
@page{size:A4 portrait!important;margin:10mm 11mm 11mm!important}
@media print{
  .page.premium-work-page{
    box-sizing:border-box!important;width:188mm!important;min-height:276mm!important;height:auto!important;max-height:none!important;
    margin:0 auto!important;padding:0!important;overflow:visible!important;background:#fff!important;color:#24384d!important;
    display:flex!important;flex-direction:column!important;gap:0!important;
    break-after:page!important;page-break-after:always!important
  }
  .premium-work-page>*{box-sizing:border-box!important;max-width:100%!important}
  .premium-work-top{
    display:flex!important;justify-content:space-between!important;align-items:flex-end!important;gap:4mm!important;
    padding:0 0 2.5mm!important;margin:0 0 3mm!important;border-bottom:1mm solid #c4a15b!important
  }
  .premium-work-top>div:first-child{min-width:0!important}
  .premium-eyebrow{font-size:7pt!important;letter-spacing:1.1px!important;color:#7c8792!important}
  .premium-work-top h2{font-size:16pt!important;line-height:1.12!important;letter-spacing:0!important;color:#203b55!important;margin:1.2mm 0 0!important}
  .premium-product-index{
    display:flex!important;align-items:center!important;gap:1.5mm!important;flex:0 0 auto!important;
    background:transparent!important;color:#9a793f!important;border:0!important;border-radius:0!important;
    padding:0 0 .6mm!important;margin:0!important;box-shadow:none!important;font-size:7pt!important;
    font-weight:750!important;letter-spacing:.7px!important;white-space:nowrap!important
  }
  .premium-product-index:before{content:"";display:block;width:3mm;height:.7mm;background:#c4a15b!important}
  .premium-product-name{font-size:13pt!important;line-height:1.22!important;color:#263f58!important;margin:0 0 1.2mm!important}
  .premium-package-line{
    display:grid!important;grid-template-columns:1fr 1fr!important;gap:4mm!important;
    font-size:7.4pt!important;line-height:1.3!important;padding:0 0 2mm!important;margin:0 0 3mm!important;
    border-bottom:.2mm solid #e2e6ea!important
  }
  .premium-package-line span{min-width:0!important;overflow-wrap:anywhere!important}
  .premium-package-line span:last-child{text-align:right!important}
  .premium-product-layout{
    display:grid!important;grid-template-columns:minmax(0,1fr) 43mm!important;gap:4mm!important;
    align-items:stretch!important;padding:2.5mm!important;margin:0 0 3mm!important;
    border:.25mm solid #dce2e8!important;border-radius:2mm!important;background:#fff!important
  }
  .premium-section-title{
    display:flex!important;align-items:baseline!important;justify-content:space-between!important;
    font-size:8pt!important;line-height:1.25!important;letter-spacing:.35px!important;color:#344e67!important;
    padding:0 0 1.5mm!important;margin:0 0 1.6mm!important;border-bottom:.25mm solid #c4a15b!important
  }
  .premium-facts{display:grid!important;grid-template-columns:1fr 1fr!important;gap:0 4mm!important}
  .premium-facts>div{
    display:grid!important;grid-template-columns:26mm 3mm minmax(0,1fr)!important;align-items:start!important;
    gap:0!important;min-width:0!important;padding:1.5mm 0!important;border-bottom:.18mm solid #e9ecef!important
  }
  .premium-facts small{font-size:6.8pt!important;line-height:1.3!important;color:#73808c!important;margin:0!important}
  .premium-facts i{font-style:normal!important;text-align:center!important;color:#8a949e!important;font-size:7pt!important;line-height:1.3!important}
  .premium-facts b{font-size:7.2pt!important;line-height:1.3!important;color:#26394d!important;font-weight:650!important;overflow-wrap:anywhere!important}
  .premium-product-image{min-height:38mm!important;padding:2mm!important;background:#fff!important;border:.25mm solid #e0e5e9!important;border-radius:1.5mm!important}
  .premium-product-image img{max-width:100%!important;max-height:44mm!important;object-fit:contain!important}
  .premium-product-note{
    display:grid!important;grid-template-columns:39mm minmax(0,1fr)!important;align-items:start!important;gap:3mm!important;
    margin:0 0 3mm!important;padding:2.5mm 3mm!important;background:#faf9f5!important;
    border:.2mm solid #e8e3d8!important;border-left:1mm solid #c4a15b!important;border-radius:1.2mm!important
  }
  .premium-product-note strong{font-size:7pt!important;line-height:1.3!important;color:#526477!important}
  .premium-product-note p{font-size:7.2pt!important;line-height:1.35!important;margin:0!important;color:#34465a!important;overflow-wrap:anywhere!important}
  .premium-reference-heading{margin:0 0 2mm!important;padding:0 0 1.5mm!important}
  .premium-reference-heading span{font-size:6.8pt!important;color:#7a8793!important}
  .premium-provider-grid-wrap{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:3mm!important;width:100%!important;margin:0!important;align-items:stretch!important}
  .premium-provider{
    display:grid!important;grid-template-columns:minmax(0,1fr) 48mm!important;grid-template-rows:auto auto auto auto!important;
    width:100%!important;min-width:0!important;margin:0!important;border:.25mm solid #d9e0e6!important;
    border-radius:1.5mm!important;background:#fff!important;overflow:hidden!important;
    break-inside:avoid!important;page-break-inside:avoid!important
  }
  .premium-provider>header{
    grid-column:1/-1!important;grid-row:1!important;display:grid!important;
    grid-template-columns:7mm minmax(0,1fr) auto!important;align-items:center!important;gap:2mm!important;
    padding:2.2mm 3mm!important;background:#f7f8f9!important;border-bottom:.2mm solid #e4e8ec!important
  }
  .premium-provider>header span{background:#8794a0!important;color:#fff!important;border-radius:.7mm!important;font-size:7pt!important;padding:1.1mm 0!important}
  .premium-provider>header b{font-size:8.5pt!important;line-height:1.25!important;color:#2b435b!important}
  .premium-provider>header strong{font-size:8pt!important;line-height:1.2!important;color:#315b49!important;background:#eef4ef!important;padding:1.2mm 2mm!important;border-radius:1mm!important;white-space:nowrap!important}
  .premium-provider-grid{
    grid-column:1!important;grid-row:2!important;display:grid!important;grid-template-columns:1fr!important;
    gap:0!important;padding:1.8mm 3mm 1mm!important;margin:0!important;min-width:0!important
  }
  .premium-provider-grid>div{
    display:grid!important;grid-template-columns:38mm 3mm minmax(0,1fr)!important;gap:0!important;
    align-items:start!important;min-width:0!important;padding:1.45mm 0!important;border-bottom:.18mm solid #edf0f2!important
  }
  .premium-provider-grid small{font-size:6.8pt!important;line-height:1.3!important;color:#74818d!important;margin:0!important}
  .premium-provider-grid i{font-style:normal!important;text-align:center!important;font-size:7pt!important;line-height:1.3!important;color:#8a949e!important}
  .premium-provider-grid b{font-size:7.2pt!important;line-height:1.3!important;color:#26394d!important;font-weight:650!important;overflow-wrap:anywhere!important}
  .premium-provider-note{
    grid-column:1!important;grid-row:3!important;margin:1.5mm 3mm 2mm!important;padding:2mm 2.5mm!important;
    background:#fbf9f3!important;border-left:.8mm solid #c4a15b!important;border-radius:0 1mm 1mm 0!important
  }
  .premium-provider-note small{font-size:6.7pt!important;line-height:1.25!important;color:#6f7c88!important;margin:0 0 1mm!important}
  .premium-provider-note p{font-size:7pt!important;line-height:1.3!important;color:#35475a!important;margin:0!important;overflow-wrap:anywhere!important}
  .premium-provider-tkdn{grid-column:1!important;grid-row:4!important;font-size:6.8pt!important;padding:0 3mm 2mm!important}
  .premium-provider-photo{
    grid-column:2!important;grid-row:2/5!important;display:flex!important;align-items:center!important;justify-content:center!important;
    min-width:0!important;min-height:0!important;padding:2mm!important;margin:2mm 2mm 2mm 0!important;
    border:.2mm solid #e2e6ea!important;border-radius:1mm!important;background:#fbfcfd!important
  }
  .premium-provider-photo img{
    display:block!important;width:100%!important;height:68mm!important;max-width:100%!important;max-height:68mm!important;
    object-fit:contain!important;object-position:center center!important
  }
  .premium-provider-link{
    grid-column:1/-1!important;grid-row:5!important;display:flex!important;flex-wrap:wrap!important;
    align-items:baseline!important;gap:1.5mm!important;margin:0 3mm!important;padding:1.8mm 0 2.2mm!important;
    border-top:.2mm solid #e7eaed!important;font-size:6.8pt!important;line-height:1.3!important;overflow-wrap:anywhere!important
  }
  .premium-provider-link span{display:inline!important;margin:0!important;font-size:6.7pt!important;color:#77838e!important;white-space:nowrap!important}
  .premium-provider-link a{display:inline!important;margin:0!important;font-size:6.7pt!important;color:#315f91!important;overflow-wrap:anywhere!important;word-break:break-all!important}
  .premium-price-summary{
    display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:3mm!important;
    margin:4mm 0 0!important;padding:2.8mm 3mm!important;background:#f7f8f9!important;
    border:.2mm solid #dfe4e8!important;border-left:1mm solid #c4a15b!important;border-radius:1mm!important
  }
  .premium-price-summary>div{min-width:0!important;padding:0 2mm!important;border-right:.2mm solid #d9dfe4!important}
  .premium-price-summary>div:last-child{border:0!important}
  .premium-price-summary small{font-size:6.5pt!important;line-height:1.25!important;color:#74818c!important}
  .premium-price-summary b{font-size:9.5pt!important;line-height:1.2!important;color:#2b4863!important;margin-top:.8mm!important}
  .premium-work-foot{font-size:6.5pt!important;line-height:1.3!important;color:#71808d!important;padding:1.8mm 2.5mm!important;margin:2mm 0 0!important;border:.2mm solid #e2e7eb!important;border-radius:1mm!important;background:#fafbfc!important}
  .premium-price-rationale{margin:2.5mm 0 0;padding:2.5mm 3mm;border:.25mm solid #d9e2ec;border-left:1mm solid #c4a15b;border-radius:1.5mm;background:#f8fafc;break-inside:avoid;page-break-inside:avoid}
  .premium-price-rationale>b{display:block;font:800 7pt Arial,sans-serif;letter-spacing:.35px;color:#344e67;margin:0 0 1.2mm}
  .premium-price-rationale>p{font-size:7.2pt;line-height:1.35;color:#34465a;margin:0;overflow-wrap:anywhere}
  .premium-price-rationale-meta{display:grid;grid-template-columns:1fr 1fr 1fr;gap:1.5mm;margin-top:1.5mm;padding-top:1.3mm;border-top:.2mm solid #e1e7ed}
  .premium-price-rationale-meta span{font-size:6.3pt;line-height:1.25;color:#6e7d8d}
  .premium-price-rationale-meta strong{display:block;color:#263f58;font-size:6.7pt;margin-top:.5mm}
  @media screen{
    .page.premium-work-page{height:auto!important;min-height:276mm!important;max-height:none!important;overflow:visible!important}
    .premium-price-rationale{margin:2mm 0 0;padding:2mm 2.5mm}
    .premium-price-rationale-meta{gap:2mm}
  }

}
`+
`/* Executive review summary: compact A4 overview */
.executive-review-summary{font-family:"Cambria",serif!important;color:#20364d!important}
.executive-review-summary .summary-kicker{font-size:7.2pt!important;margin-bottom:1.2mm!important}
.executive-review-summary .summary-title{font-size:16pt!important;margin-bottom:1mm!important}
.executive-review-summary .summary-lead{font-size:8.2pt!important;margin-bottom:2mm!important}
.executive-review-summary .summary-identity{padding:2mm 2.5mm!important;margin-bottom:2.2mm!important;gap:1mm 3mm!important}
.executive-review-summary .summary-identity span{font-size:6.2pt!important}
.executive-review-summary .summary-identity b{font-size:8pt!important}
.executive-section{margin:0 0 2.2mm!important;break-inside:avoid!important;page-break-inside:avoid!important}
.executive-section h3,.executive-conclusion h3{font:800 8pt Arial,sans-serif!important;letter-spacing:.45px!important;color:#17365d!important;margin:0 0 1.2mm!important;padding:0 0 .8mm!important;border-bottom:.35mm solid #c69b45!important}
.executive-metrics{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:1.5mm!important}
.executive-metric{min-width:0!important;padding:1.5mm!important;border:.3mm solid #d6e0ea!important;border-radius:1.5mm!important;background:#f6f8fb!important}
.executive-metric span{display:block;font:700 6.2pt Arial,sans-serif!important;color:#61758a!important}
.executive-metric b{display:block;font:800 15pt Arial,sans-serif!important;color:#17365d!important;margin:.4mm 0!important}
.executive-metric small{display:block;font:6pt Arial,sans-serif!important;line-height:1.15!important;color:#52677d!important}
.executive-aspects{display:grid!important;grid-template-columns:1fr 1fr!important;gap:1mm 3mm!important}
.executive-aspects>div{display:flex!important;justify-content:space-between!important;align-items:start!important;gap:2mm!important;padding:1mm 0!important;border-bottom:.2mm solid #e5ebf1!important;font-size:7pt!important}
.executive-aspects b{font-weight:600!important;color:#293f56!important}
.executive-aspects span{flex:0 0 auto!important;font:700 6.4pt Arial,sans-serif!important;color:#315b7e!important;white-space:nowrap!important}
.executive-findings{list-style:none!important;padding:0!important;margin:0!important;display:grid!important;grid-template-columns:1fr 1fr!important;gap:1mm 3mm!important}
.executive-findings li{min-width:0!important;padding:1mm 1.5mm!important;border-left:.8mm solid #c69b45!important;background:#f8f9fb!important;break-inside:avoid!important}
.executive-findings li>b{display:inline!important;font-size:6.8pt!important;color:#253d55!important}
.executive-findings li>span{display:block!important;font:700 6pt Arial,sans-serif!important;color:#8a5b21!important}
.executive-findings p{font-size:6.1pt!important;line-height:1.15!important;color:#65768a!important;margin:.5mm 0 0!important}
.executive-more,.executive-muted{font-size:6.5pt!important;color:#66798c!important;margin:.8mm 0 0!important}
.executive-clear{font-size:7pt!important;line-height:1.25!important;color:#315b4b!important;margin:0!important;padding:1.5mm 2mm!important;background:#f1f7f3!important;border-left:1mm solid #4c8b67!important}
.executive-conclusion{margin:0!important;padding:2mm 2.5mm!important;border:.35mm solid #cbd8e5!important;border-left:1mm solid #c69b45!important;border-radius:1.5mm!important;background:#f7f9fc!important;break-inside:avoid!important;page-break-inside:avoid!important}
.executive-conclusion>p{font-size:7.5pt!important;line-height:1.25!important;font-weight:600!important;color:#203b56!important;margin:0!important}
.executive-conclusion .executive-note{font-size:6.8pt!important;font-weight:400!important;color:#52677b!important;margin-top:1mm!important}
.executive-conclusion small{display:block;font-size:6pt!important;line-height:1.15!important;color:#77879a!important;margin-top:1mm!important;padding-top:1mm!important;border-top:.2mm solid #dce4ec!important}
.executive-review-summary .summary-signatures{margin-top:2.5mm!important;column-gap:10mm!important}
.executive-review-summary .summary-signatures .signature-role{font-size:7pt!important;min-height:5mm!important}
.executive-review-summary .summary-signatures .signature-cell{font-size:7.5pt!important}
.executive-review-summary .summary-signatures .signature-space{height:12mm!important}
@media print{.executive-review-summary{break-after:page!important;page-break-after:always!important}.executive-review-summary .executive-section,.executive-conclusion,.executive-findings li{break-inside:avoid!important;page-break-inside:avoid!important}}
@media screen{.page{width:210mm!important;height:297mm!important;min-height:297mm!important;margin:10mm auto!important;padding:15mm 15mm 18mm 20mm!important;box-sizing:border-box!important;box-shadow:0 2px 12px #0002}.summary-cards{grid-template-columns:1fr 1fr!important}.summary-identity{grid-template-columns:1fr 1fr!important}.summary-identity>div:first-child{grid-column:1/-1!important}}
/* Three-provider layout: three compact cards aligned across the A4 sheet */
.premium-work-page .premium-provider-grid-wrap.provider-count-3{
  display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;
  gap:1.6mm!important;width:100%!important;align-items:stretch!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider{
  display:flex!important;flex-direction:column!important;grid-template-columns:none!important;grid-template-rows:none!important;
  width:auto!important;min-width:0!important;height:100%!important;margin:0!important;overflow:hidden!important;
  border:.25mm solid #d5dee8!important;border-radius:1.4mm!important;background:#fff!important;
  break-inside:avoid!important;page-break-inside:avoid!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider>header{
  display:grid!important;grid-template-columns:4mm minmax(0,1fr)!important;gap:1mm!important;align-items:start!important;
  padding:1.2mm 1.3mm!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider>header span{font-size:5pt!important;padding:.7mm 0!important}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider>header b{
  min-width:0!important;font-size:5.4pt!important;line-height:1.15!important;overflow-wrap:anywhere!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider>header strong{
  grid-column:1/-1!important;justify-self:end!important;font-size:5.4pt!important;line-height:1.1!important;
  padding:.7mm 1mm!important;margin-top:.4mm!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-grid{
  display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:0!important;
  padding:1mm 1.3mm!important;margin:0!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-grid>div{
  display:grid!important;grid-template-columns:15mm 1mm minmax(0,1fr)!important;gap:0!important;
  align-items:start!important;min-width:0!important;padding:.7mm 0!important;border-bottom:.18mm solid #edf0f3!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-grid small{
  display:block!important;font-size:4.7pt!important;line-height:1.12!important;overflow-wrap:anywhere!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-grid i{font-size:4.8pt!important;line-height:1.12!important}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-grid b{
  display:block!important;min-width:0!important;font-size:5.1pt!important;line-height:1.15!important;
  overflow-wrap:anywhere!important;word-break:break-word!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-note{
  display:block!important;grid-column:auto!important;grid-row:auto!important;margin:0 1.3mm 1mm!important;
  padding:.9mm 1mm!important;border-left:.65mm solid #c4a15b!important;background:#fbf9f3!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-note small{
  display:block!important;font-size:4.6pt!important;line-height:1.1!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-note p{
  font-size:4.8pt!important;line-height:1.15!important;margin:.5mm 0 0!important;overflow-wrap:anywhere!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-tkdn{
  font-size:4.8pt!important;line-height:1.15!important;padding:0 1.3mm 1mm!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-photo{
  display:flex!important;align-items:center!important;justify-content:center!important;min-height:0!important;
  padding:.5mm 1.3mm 1mm!important;margin:0!important;border:0!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-photo img{
  display:block!important;width:auto!important;height:auto!important;max-width:100%!important;max-height:12mm!important;object-fit:contain!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-link{
  display:block!important;margin:0 1.3mm!important;padding:.8mm 0 1mm!important;font-size:4.6pt!important;
  line-height:1.12!important;overflow-wrap:anywhere!important;word-break:break-word!important;border-top:.18mm solid #edf0f3!important
}
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-link span,
.premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-link a{
  display:block!important;font-size:4.6pt!important;line-height:1.12!important;overflow-wrap:anywhere!important;
  word-break:break-all!important;white-space:normal!important
}

/* Automatic supplier analysis: isolated to the additional BA Reviu page only */
.automatic-analysis-page{font-family:"Cambria",serif!important;color:#24384d!important;padding:1mm 0 2mm!important}
.auto-analysis-kicker{font:800 7pt Arial,sans-serif!important;letter-spacing:1.15px!important;color:#8a7045!important;margin:0 0 1.5mm!important}
.automatic-analysis-page h2{font:800 16pt Arial,sans-serif!important;letter-spacing:.1px!important;color:#17365d!important;margin:0 0 1.5mm!important;padding:0 0 2mm!important;border-bottom:1mm solid #c4a15b!important}
.auto-analysis-lead{font-size:8.2pt!important;line-height:1.3!important;color:#5b6e82!important;margin:0 0 3mm!important}
.automatic-analysis-page h3{font:800 8pt Arial,sans-serif!important;letter-spacing:.3px!important;color:#17365d!important;margin:3mm 0 1.3mm!important;padding:0 0 1mm!important;border-bottom:.35mm solid #c4a15b!important;break-after:avoid!important;page-break-after:avoid!important}
.auto-analysis-facts{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:1.5mm!important;margin:0 0 2mm!important}
.auto-analysis-facts>div{min-width:0!important;padding:1.7mm!important;border:.25mm solid #d8e1ea!important;border-radius:1mm!important;background:#f6f8fb!important}
.auto-analysis-facts span{display:block!important;font:700 5.8pt Arial,sans-serif!important;color:#758397!important;line-height:1.2!important}
.auto-analysis-facts b{display:block!important;font:800 12pt Arial,sans-serif!important;color:#17365d!important;margin-top:.6mm!important;overflow-wrap:anywhere!important}
.auto-analysis-table{width:100%!important;border-collapse:collapse!important;table-layout:fixed!important;font-size:6.8pt!important;line-height:1.2!important;margin:0 0 1.5mm!important}
/* Kolom nomor dibuat ringkas; ruang tabel dialihkan ke kolom informasi. */
.auto-analysis-table th:first-child,.auto-analysis-table td:first-child{width:4.5%!important;min-width:0!important;text-align:center!important;padding-left:.4mm!important;padding-right:.4mm!important;white-space:nowrap!important;font-variant-numeric:tabular-nums!important}
.auto-analysis-items-table th:nth-child(1),.auto-analysis-items-table td:nth-child(1){width:4.5%!important}
.auto-analysis-items-table th:nth-child(2),.auto-analysis-items-table td:nth-child(2){width:15%!important}
.auto-analysis-items-table th:nth-child(3),.auto-analysis-items-table td:nth-child(3){width:16%!important}
.auto-analysis-items-table th:nth-child(4),.auto-analysis-items-table td:nth-child(4){width:12%!important}
.auto-analysis-items-table th:nth-child(5),.auto-analysis-items-table td:nth-child(5){width:10%!important}
.auto-analysis-items-table th:nth-child(6),.auto-analysis-items-table td:nth-child(6){width:12%!important}
.auto-analysis-items-table th:nth-child(7),.auto-analysis-items-table td:nth-child(7){width:18%!important}
.auto-analysis-items-table th:nth-child(8),.auto-analysis-items-table td:nth-child(8){width:12.5%!important}
.auto-analysis-scenario-table th:nth-child(1),.auto-analysis-scenario-table td:nth-child(1){width:4.5%!important}
.auto-analysis-scenario-table th:nth-child(2),.auto-analysis-scenario-table td:nth-child(2){width:24%!important}
.auto-analysis-scenario-table th:nth-child(3),.auto-analysis-scenario-table td:nth-child(3){width:15%!important}
.auto-analysis-scenario-table th:nth-child(4),.auto-analysis-scenario-table td:nth-child(4){width:17%!important}
.auto-analysis-scenario-table th:nth-child(5),.auto-analysis-scenario-table td:nth-child(5){width:39.5%!important}
.auto-analysis-mix-table th:nth-child(1),.auto-analysis-mix-table td:nth-child(1){width:4.5%!important}
.auto-analysis-mix-table th:nth-child(2),.auto-analysis-mix-table td:nth-child(2){width:23%!important}
.auto-analysis-mix-table th:nth-child(3),.auto-analysis-mix-table td:nth-child(3){width:21%!important}
.auto-analysis-mix-table th:nth-child(4),.auto-analysis-mix-table td:nth-child(4){width:16%!important}
.auto-analysis-mix-table th:nth-child(5),.auto-analysis-mix-table td:nth-child(5){width:13%!important}
.auto-analysis-mix-table th:nth-child(6),.auto-analysis-mix-table td:nth-child(6){width:22.5%!important}
.auto-analysis-table th,.auto-analysis-table td{border:.25mm solid #cbd5df!important;padding:1.1mm 1mm!important;vertical-align:top!important;overflow-wrap:anywhere!important;word-break:normal!important}
.auto-analysis-table th{background:#17365d!important;color:#fff!important;font:700 6.3pt Arial,sans-serif!important;text-align:center!important}
.auto-analysis-table tbody tr{break-inside:avoid!important;page-break-inside:avoid!important}
.auto-analysis-table tbody tr:nth-child(even){background:#f7f9fb!important}
.auto-analysis-table small{font-size:5.8pt!important;color:#697b8d!important}
.auto-analysis-table .auto-center{text-align:center!important}
.auto-analysis-table .auto-money{text-align:right!important;white-space:nowrap!important;font-variant-numeric:tabular-nums!important}
.auto-analysis-table .auto-muted{color:#788697!important;font-style:italic!important;text-align:center!important}
.auto-analysis-note{font-size:6.5pt!important;line-height:1.2!important;color:#765b2b!important;background:#fbf8f0!important;border-left:.8mm solid #c4a15b!important;padding:1.5mm 2mm!important;margin:1.5mm 0 2mm!important}
.auto-analysis-observations{padding:1.8mm 2.2mm!important;background:#f7f9fb!important;border:.25mm solid #d9e2eb!important;border-radius:1mm!important}
.auto-analysis-observations p{font-size:7pt!important;line-height:1.25!important;color:#33485d!important;margin:0 0 1.2mm!important}
.auto-analysis-observations p:last-child{margin-bottom:0!important}
.auto-analysis-conclusion{padding:2.4mm 3mm!important;background:#f5f8fb!important;border:.35mm solid #cbd8e5!important;border-left:1mm solid #c4a15b!important;border-radius:1.3mm!important;break-inside:avoid!important;page-break-inside:avoid!important}
.auto-analysis-conclusion p{font-size:8pt!important;line-height:1.35!important;font-weight:600!important;color:#203b56!important;margin:0!important}
.auto-analysis-conclusion small{display:block!important;font-size:6.6pt!important;line-height:1.25!important;color:#6c7b8b!important;margin-top:1.5mm!important;padding-top:1.2mm!important;border-top:.2mm solid #dce4ec!important}
@media print{
 .automatic-analysis-page{break-after:page!important;page-break-after:always!important}
 .auto-analysis-table thead{display:table-header-group!important}
 .auto-analysis-table tr,.auto-analysis-conclusion{break-inside:avoid!important;page-break-inside:avoid!important}
}
@media screen{
 .automatic-analysis-page{width:210mm!important;min-height:297mm!important;margin:10mm auto!important;padding:15mm 15mm 18mm 20mm!important;box-sizing:border-box!important;box-shadow:0 2px 12px #0002!important}
}
.automatic-efficiency-page{font-family:"Cambria",serif!important;color:#263b52!important;padding:1mm 0 2mm!important;break-after:page!important;page-break-after:always!important}
.eff-kicker{font:800 7pt Arial,sans-serif!important;letter-spacing:1.15px!important;color:#8a7045!important;margin:0 0 1.5mm!important}
.automatic-efficiency-page h2{font:800 16pt Arial,sans-serif!important;color:#17365d!important;margin:0 0 1.5mm!important;padding:0 0 2mm!important;border-bottom:1mm solid #c4a15b!important}
.eff-lead{font-size:8pt!important;line-height:1.35!important;color:#5b6e82!important;margin:0 0 3mm!important}
.automatic-efficiency-page h3{font:800 8pt Arial,sans-serif!important;color:#17365d!important;margin:3mm 0 1.3mm!important;padding:0 0 1mm!important;border-bottom:.35mm solid #c4a15b!important;break-after:avoid!important;page-break-after:avoid!important}
.eff-facts{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:1.5mm!important;margin:0 0 2mm!important}
.eff-facts>div{min-width:0!important;padding:1.7mm!important;border:.25mm solid #d8e1ea!important;border-radius:1mm!important;background:#f6f8fb!important}
.eff-facts span{display:block!important;font:700 5.7pt Arial,sans-serif!important;color:#758397!important}
.eff-facts b{display:block!important;font:800 12pt Arial,sans-serif!important;color:#17365d!important;margin-top:.6mm!important}
.eff-table{width:100%!important;border-collapse:collapse!important;table-layout:fixed!important;font-size:6.5pt!important;line-height:1.2!important;margin:0 0 1.5mm!important}
/* Kolom No. hanya selebar nomor urut; ruang utama diberikan pada informasi. */
.eff-supplier-table th:first-child,.eff-supplier-table td:first-child{width:4%!important;text-align:center!important;padding-left:.35mm!important;padding-right:.35mm!important;white-space:nowrap!important}
.eff-supplier-table th:nth-child(2),.eff-supplier-table td:nth-child(2){width:19%!important}
.eff-supplier-table th:nth-child(3),.eff-supplier-table td:nth-child(3){width:13%!important}
.eff-supplier-table th:nth-child(4),.eff-supplier-table td:nth-child(4){width:12%!important}
.eff-supplier-table th:nth-child(5),.eff-supplier-table td:nth-child(5){width:12%!important}
.eff-supplier-table th:nth-child(6),.eff-supplier-table td:nth-child(6){width:11%!important}
.eff-supplier-table th:nth-child(7),.eff-supplier-table td:nth-child(7){width:10%!important}
.eff-supplier-table th:nth-child(8),.eff-supplier-table td:nth-child(8){width:19%!important}
.eff-pick-table th:first-child,.eff-pick-table td:first-child{width:4%!important;text-align:center!important;padding-left:.35mm!important;padding-right:.35mm!important;white-space:nowrap!important}
.eff-pick-table th:nth-child(2),.eff-pick-table td:nth-child(2){width:23%!important}
.eff-pick-table th:nth-child(3),.eff-pick-table td:nth-child(3){width:21%!important}
.eff-pick-table th:nth-child(4),.eff-pick-table td:nth-child(4){width:16%!important}
.eff-pick-table th:nth-child(5),.eff-pick-table td:nth-child(5){width:13%!important}
.eff-pick-table th:nth-child(6),.eff-pick-table td:nth-child(6){width:23%!important}
.eff-table th,.eff-table td{border:.25mm solid #cbd5df!important;padding:1mm .9mm!important;vertical-align:top!important;overflow-wrap:anywhere!important}
.eff-table th{background:#17365d!important;color:#fff!important;font:700 5.8pt Arial,sans-serif!important;text-align:center!important}
.eff-table tbody tr{break-inside:avoid!important;page-break-inside:avoid!important}
.eff-table tbody tr:nth-child(even){background:#f7f9fb!important}
.eff-table small{display:block!important;font-size:5.5pt!important;color:#687b8e!important;margin-top:.5mm!important}
.eff-table .eff-money{text-align:right!important;font-variant-numeric:tabular-nums!important}
.eff-table .eff-center{text-align:center!important}
.eff-table .eff-muted{color:#788697!important;font-style:italic!important;text-align:center!important}
.eff-gap{font-size:6.5pt!important;line-height:1.3!important;color:#765b2b!important;background:#fbf8f0!important;border-left:.8mm solid #c4a15b!important;padding:1.4mm 2mm!important;margin:1.3mm 0 2mm!important}
.eff-recommend{padding:2.4mm 3mm!important;border:.35mm solid #cbd8e5!important;border-left:1mm solid #c4a15b!important;border-radius:1.3mm!important;break-inside:avoid!important;page-break-inside:avoid!important}
.eff-recommend-label{font:800 6pt Arial,sans-serif!important;letter-spacing:1px!important;color:#7a8794!important;margin-bottom:1mm!important}
.eff-recommend>b{font:800 9pt Arial,sans-serif!important;color:#203b56!important}
.eff-recommend p{font-size:7.2pt!important;line-height:1.35!important;color:#33485d!important;margin:1mm 0 0!important}
.eff-recommend-single{background:#f2f8f5!important;border-color:#cfe4d8!important;border-left-color:#398065!important}
.eff-recommend-mixed{background:#fff8ed!important;border-color:#efdfc3!important;border-left-color:#c18c3d!important}
.eff-recommend-neutral{background:#f4f7fb!important;border-color:#dce5ee!important;border-left-color:#6e8daa!important}
.eff-logic-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:1.5mm!important;margin-top:2mm!important}
.eff-logic-grid article{padding:1.7mm 2mm!important;border:.25mm solid #dce4ec!important;background:#f8fafc!important;border-radius:1mm!important;break-inside:avoid!important}
.eff-logic-grid b{font:800 6.5pt Arial,sans-serif!important;color:#17365d!important}
.eff-logic-grid p{font-size:6.2pt!important;line-height:1.25!important;color:#53677b!important;margin:1mm 0 0!important}
.eff-final-note{margin-top:2mm!important;padding:1.8mm 2mm!important;border-top:.4mm solid #c4a15b!important;background:#f7f9fb!important;color:#65778a!important;font-size:6.2pt!important;line-height:1.3!important}
.eff-final-note b{color:#304c68!important}
@media print{.automatic-efficiency-page{break-after:page!important;page-break-after:always!important}.eff-table thead{display:table-header-group!important}.eff-table tr,.eff-recommend,.eff-logic-grid article{break-inside:avoid!important;page-break-inside:avoid!important}}
@media screen{.automatic-efficiency-page{width:210mm!important;min-height:297mm!important;margin:10mm auto!important;padding:15mm 15mm 18mm 20mm!important;box-sizing:border-box!important;box-shadow:0 2px 12px #0002!important}}
`+'</style></head><body>'+
  '<section class="page"><h1 class="doc-title">BERITA ACARA REVIU DOKUMEN PERSIAPAN PENGADAAN E-PURCHASING</h1><table class="meta">'+meta+'</table><table class="data-table"><colgroup><col style="width:6%"><col style="width:23%"><col style="width:43%"><col style="width:28%"></colgroup><thead><tr><th>No.</th><th>Tinjauan</th><th>Hasil rekomendasi Pejabat Pengadaan</th><th>Tanggapan</th></tr></thead><tbody>'+rows+'</tbody></table><h3>Rekomendasi Hasil Reviu</h3><p>'+esc(recommendation)+'</p><h3>Catatan</h3><p>'+esc(notes)+'</p>'+selectedNarrativeSection+'</section>'+automaticAnalysisHtml+automaticEfficiencyHtml+productWorkPages+fourPartReviewHtml+reviewAttachmentsHtml+'</body></html>';
  return html;
}
export async function openReviewPrint(db,id,preopenedWindow=null){
  const w=preopenedWindow||reservePrintWindow('Menyiapkan berita acara reviu...','Izinkan pop-up browser untuk mencetak berita acara reviu.');
  try{const html=await buildReviewHtml(db,id);await renderDocumentPdf(w,html);}
  catch(error){w.close();throw error;}
}

function reservePrintWindow(message,errorMessage){
  const w=window.open('','_blank');
  if(!w)throw new Error(errorMessage);
  w.document.open();
  w.document.write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Menyiapkan dokumen</title><style>body{font:16px Arial,sans-serif;color:#17365d;padding:32px;text-align:center}</style></head><body>'+message+'</body></html>');
  w.document.close();
  return w;
}

export async function openProcurementPrint(db, id, preopenedWindow=null) {
  const w=preopenedWindow||reservePrintWindow('Menyiapkan surat pesanan...','Izinkan pop-up browser untuk mencetak dokumen.');
  try{const html=await buildProcurementHtml(db,id);await renderDocumentPdf(w,html);}
  catch(error){w.close();throw error;}
}

export async function openAllDocumentsPrint(db,id,preopenedWindow=null){
  const w=preopenedWindow||reservePrintWindow('Menyiapkan seluruh dokumen...','Izinkan pop-up browser untuk mencetak seluruh dokumen.');
  if(preopenedWindow){w.document.open();w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Menyiapkan dokumen</title></head><body style="font:16px Arial;padding:32px">Menyiapkan seluruh dokumen...</body></html>');w.document.close();}
  try{
  const [surat,koordinasi,reviu]=await Promise.all([
    buildProcurementHtml(db,id),
    buildCoordinationHtml(db,id),
    buildReviewHtml(db,id)
  ]);
  const extract=(html)=>{
    const styles=Array.from(html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi),match=>match[1]).join("\n");
    const body=(html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)||[])[1]||"";
    if(!body.trim())throw new Error("Salah satu dokumen tidak memiliki isi. Cetak keseluruhan dibatalkan.");
    return {styles,body};
  };
  const docs=[surat,koordinasi,reviu].map(extract);
  const scopeCss=(css,scope)=>{
    let output="",position=0;
    while(position<css.length){
      const open=css.indexOf("{",position);
      if(open<0){output+=css.slice(position);break;}
      const header=css.slice(position,open).trim();
      let depth=1,cursor=open+1;
      while(cursor<css.length&&depth){if(css[cursor]==="{")depth++;else if(css[cursor]==="}")depth--;cursor++;}
      const inner=css.slice(open+1,cursor-1);
      if(/^@page\b/i.test(header)){}
      else if(/^@(media|supports|container|layer)\b/i.test(header))output+=header+"{"+scopeCss(inner,scope)+"}";
      else if(/^@(font-face|keyframes|-webkit-keyframes|counter-style|property)\b/i.test(header))output+=header+"{"+inner+"}";
      else{
        const selectors=header.split(/,(?![^()]*\))/).map(selector=>{
          const value=selector.trim();
          if(!value)return "";
          if(/^(html|body|:root)$/i.test(value))return scope;
          if(/^(html|body|:root)\s+/.test(value))return scope+value.replace(/^(html|body|:root)/i,"");
          return scope+" "+value;
        }).filter(Boolean).join(",");
        output+=selectors+"{"+inner+"}";
      }
      position=cursor;
    }
    return output;
  };
  const styleText=docs.map((doc,index)=>scopeCss(doc.styles,".combined-part-"+(index+1))).join("\n");
  const bodyText=docs.map((doc,index)=>'<div class="combined-part combined-part-'+(index+1)+'">'+doc.body+'</div>').join("");
  const titleMatch=surat.match(/<title>([\s\S]*?)<\/title>/i);
  const title=(titleMatch?.[1]||"Dokumen Pengadaan").replace(/<[^>]*>/g,"");
  const filename=(title.replace(/^Dokumen\s*/i,"").replace(/[^a-z0-9-_ ]/gi,"").trim().replace(/\s+/g,"_")||"Dokumen_Pengadaan")+"_Lengkap";
  const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+filename+'</title><style>'+styleText+
    '\n@page{size:A4 portrait!important;margin:0!important}*{box-sizing:border-box}html,body{width:210mm!important;margin:0!important;padding:0!important;background:#fff!important}body{overflow:visible!important}.combined-part{display:block;position:relative;width:210mm!important;margin:0!important;padding:0!important;break-before:auto;page-break-before:auto}.combined-part-2,.combined-part-3{break-before:page;page-break-before:always}.combined-part-1 .page:last-of-type,.combined-part-2 .page:last-of-type,.combined-part-3 .page:last-of-type{break-after:auto!important;page-break-after:auto!important}.combined-part-3 .page{width:210mm!important;min-height:0!important;height:auto!important;margin:0!important;padding:18mm 15mm 20mm 20mm!important;-webkit-box-decoration-break:clone!important;box-decoration-break:clone!important;overflow:visible!important;box-shadow:none!important;break-inside:auto!important;page-break-inside:auto!important}.combined-part-3 .page.work-page,.combined-part-3 .page.attachment-page{break-before:auto!important;page-break-before:auto!important}.combined-part-3 table{max-width:100%!important}.combined-part-3 tr{break-inside:avoid;page-break-inside:avoid}@media screen{html,body{width:auto!important;background:#e8ebef!important}.combined-part{margin:10mm auto!important;background:#fff;box-shadow:0 2px 12px #0002}}@media print{html,body,.combined-part{background:#fff!important}.combined-part{margin:0!important}.combined-part-3 .page{margin:0!important}}' + `
/* Premium worksheet overrides in combined print: keep A4 sizing and product cards intact */
.combined-part-3 .page.premium-work-page{width:210mm!important;height:297mm!important;min-height:297mm!important;max-height:297mm!important;margin:0!important;padding:10mm 11mm 11mm!important;display:flex!important;flex-direction:column!important;gap:2.6mm!important;overflow:hidden!important;break-inside:avoid!important;page-break-inside:avoid!important;break-after:page!important;page-break-after:always!important;box-sizing:border-box!important}
.combined-part-3 .premium-work-page .premium-work-top{display:flex!important;align-items:center!important;margin:2mm 0 1mm!important;padding-bottom:2.5mm!important}
.combined-part-3 .premium-work-page .premium-work-top h2{font-size:15.5pt!important;line-height:1.12!important;margin:2mm 0!important}
.combined-part-3 .premium-work-page .premium-product-layout{display:grid!important;grid-template-columns:minmax(0,1fr) 34mm!important;gap:3.5mm!important;align-items:stretch!important}
.combined-part-3 .premium-work-page .premium-facts{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:1.2mm 4mm!important}
.combined-part-3 .premium-work-page .premium-facts>div{display:grid!important;grid-template-columns:minmax(23mm,29mm) 2mm minmax(0,1fr)!important;align-items:start!important;gap:0!important}
.combined-part-3 .premium-work-page .premium-product-image{display:flex!important;align-items:center!important;justify-content:center!important;min-height:32mm!important;padding:2mm!important;overflow:hidden!important}
.combined-part-3 .premium-work-page .premium-product-image img{display:block!important;width:auto!important;height:auto!important;max-width:100%!important;max-height:38mm!important;object-fit:contain!important}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:2.5mm!important;align-items:stretch!important;width:100%!important}
.combined-part-3 .premium-work-page .premium-provider{display:block!important;width:100%!important;min-width:0!important;max-width:none!important;break-inside:avoid!important;page-break-inside:avoid!important}
.combined-part-3 .premium-work-page .premium-provider-grid{display:grid!important;grid-template-columns:1fr!important;gap:0!important;padding:1.8mm 2.4mm!important}
.combined-part-3 .premium-work-page .premium-provider-grid>div{display:grid!important;grid-template-columns:minmax(27mm,34mm) 2mm minmax(0,1fr)!important;gap:0!important;align-items:start!important}
.combined-part-3 .premium-work-page .premium-provider-photo img{display:block!important;max-width:100%!important;max-height:18mm!important;width:auto!important;height:auto!important;object-fit:contain!important}
.combined-part-3 .premium-work-page .premium-price-summary{margin-top:auto!important}
.combined-part-3 .premium-work-page .premium-work-foot{margin-top:0!important}
.combined-part-3 .premium-work-page{width:210mm!important;height:297mm!important;min-height:297mm!important;max-height:297mm!important;padding:10mm 11mm 11mm!important;gap:2mm!important;overflow:hidden!important;box-sizing:border-box!important;background:#fff!important}
.combined-part-3 .premium-work-page .premium-product-layout{grid-template-columns:minmax(0,1fr) 38mm!important;padding:2mm!important;border:.35mm solid #c9d6e5!important;border-radius:2.5mm!important;background:#f8fafd!important}
.combined-part-3 .premium-work-page .premium-product-note{display:grid!important;grid-template-columns:37mm minmax(0,1fr)!important;gap:2mm!important;padding:1.8mm 2.5mm!important;border:.3mm solid #cbd9e9!important;border-left:1mm solid #d2a64c!important;border-radius:2mm!important;background:#f2f6fc!important}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:2mm!important;align-items:stretch!important}
.combined-part-3 .premium-work-page .premium-provider{display:block!important;width:100%!important;max-width:none!important;min-width:0!important;border:.4mm solid #cbd8e7!important;border-radius:2.3mm!important;break-inside:avoid!important;page-break-inside:avoid!important}
.combined-part-3 .premium-work-page .premium-provider-grid{display:grid!important;grid-template-columns:1fr!important;padding:1.5mm 2mm!important}
.combined-part-3 .premium-work-page .premium-provider-grid>div{display:grid!important;grid-template-columns:25mm 2mm minmax(0,1fr)!important}
.combined-part-3 .premium-work-page .premium-price-summary{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;margin-top:auto!important}

/* In the combined PDF, the later two-column override used to push the third
   provider card below the fixed-height worksheet, where overflow:hidden clipped it. */
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3{
  display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;
  gap:1.4mm!important;align-items:stretch!important;width:100%!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider{
  display:flex!important;flex-direction:column!important;grid-template-columns:none!important;grid-template-rows:none!important;
  width:auto!important;min-width:0!important;height:100%!important;margin:0!important;overflow:hidden!important;
  border:.25mm solid #d5dee8!important;border-radius:1.4mm!important;background:#fff!important;
  break-inside:avoid!important;page-break-inside:avoid!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider>header{
  display:grid!important;grid-template-columns:4mm minmax(0,1fr)!important;gap:1mm!important;align-items:start!important;
  padding:1.2mm 1.3mm!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider>header span{font-size:5pt!important;padding:.7mm 0!important}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider>header b{
  min-width:0!important;font-size:5.4pt!important;line-height:1.15!important;overflow-wrap:anywhere!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider>header strong{
  grid-column:1/-1!important;justify-self:end!important;font-size:5.4pt!important;line-height:1.1!important;
  padding:.7mm 1mm!important;margin-top:.4mm!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-grid{
  display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:0!important;padding:1mm 1.3mm!important;margin:0!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-grid>div{
  display:grid!important;grid-template-columns:15mm 1mm minmax(0,1fr)!important;gap:0!important;
  align-items:start!important;min-width:0!important;padding:.7mm 0!important;border-bottom:.18mm solid #edf0f3!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-grid small{
  display:block!important;font-size:4.7pt!important;line-height:1.12!important;overflow-wrap:anywhere!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-grid i{font-size:4.8pt!important;line-height:1.12!important}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-grid b{
  display:block!important;min-width:0!important;font-size:5.1pt!important;line-height:1.15!important;
  overflow-wrap:anywhere!important;word-break:break-word!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-note{
  display:block!important;grid-column:auto!important;grid-row:auto!important;margin:0 1.3mm 1mm!important;
  padding:.9mm 1mm!important;border-left:.65mm solid #c4a15b!important;background:#fbf9f3!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-note small{
  display:block!important;font-size:4.6pt!important;line-height:1.1!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-note p{
  font-size:4.8pt!important;line-height:1.15!important;margin:.5mm 0 0!important;overflow-wrap:anywhere!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-tkdn{
  font-size:4.8pt!important;line-height:1.15!important;padding:0 1.3mm 1mm!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-photo{
  display:flex!important;align-items:center!important;justify-content:center!important;min-height:0!important;
  padding:.5mm 1.3mm 1mm!important;margin:0!important;border:0!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-photo img{
  display:block!important;width:auto!important;height:auto!important;max-width:100%!important;max-height:12mm!important;object-fit:contain!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-link{
  display:block!important;margin:0 1.3mm!important;padding:.8mm 0 1mm!important;font-size:4.6pt!important;
  line-height:1.12!important;overflow-wrap:anywhere!important;word-break:break-word!important;border-top:.18mm solid #edf0f3!important
}
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-link span,
.combined-part-3 .premium-work-page .premium-provider-grid-wrap.provider-count-3 .premium-provider-link a{
  display:block!important;font-size:4.6pt!important;line-height:1.12!important;overflow-wrap:anywhere!important;
  word-break:break-all!important;white-space:normal!important
}
` +
'img{max-width:100%;}</style></head><body>'+bodyText+'</body></html>';
  await renderDocumentPdf(w,html);
  }catch(error){try{w.document.open();w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Gagal menyiapkan dokumen</title></head><body style="font:16px Arial;padding:32px;color:#8b2525"><h2>Gagal menyiapkan seluruh dokumen</h2><p>'+String(error?.message||error).replace(/[&<>\"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[ch]))+'</p><p>Tutup tab ini dan coba kembali.</p></body></html>');w.document.close();}catch{}throw error;}
}