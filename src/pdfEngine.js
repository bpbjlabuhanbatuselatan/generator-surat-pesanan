const HTML2CANVAS_URLS = [
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'
];
const JSPDF_URLS = [
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'
];

function showStatus(win, title, detail) {
  if (!win || win.closed) return;
  const heading = win.document.getElementById('pdf-status-title');
  const message = win.document.getElementById('pdf-status-detail');
  if (heading) heading.textContent = title;
  if (message) message.textContent = detail;
}

function loadScript(doc, urls, libraryName) {
  return new Promise((resolve, reject) => {
    let index = 0;
    let lastError = null;

    const attempt = () => {
      if (index >= urls.length) {
        reject(new Error(libraryName + ' gagal dimuat. Periksa koneksi internet lalu coba lagi.'));
        return;
      }

      const url = urls[index++];
      const script = doc.createElement('script');
      let settled = false;
      const timeout = doc.defaultView.setTimeout(() => {
        if (settled) return;
        settled = true;
        script.remove();
        lastError = new Error('Waktu pemuatan habis: ' + url);
        attempt();
      }, 30000);

      script.async = true;
      script.src = url;
      script.onload = () => {
        if (settled) return;
        settled = true;
        doc.defaultView.clearTimeout(timeout);
        resolve();
      };
      script.onerror = () => {
        if (settled) return;
        settled = true;
        doc.defaultView.clearTimeout(timeout);
        script.remove();
        lastError = new Error('Tidak dapat memuat: ' + url);
        attempt();
      };
      doc.head.appendChild(script);
    };

    attempt();
  });
}

function waitForImages(root, win) {
  const images = Array.from(root.querySelectorAll('img'));
  return Promise.race([
    Promise.all(images.map(image => {
      if (image.complete) return Promise.resolve();
      return new Promise(resolve => {
        image.addEventListener('load', resolve, { once: true });
        image.addEventListener('error', resolve, { once: true });
      });
    })),
    new Promise(resolve => win.setTimeout(resolve, 30000))
  ]);
}

function mountPageAtTop(doc, page) {
  const originalParent = page.parentElement;
  if (!originalParent) throw new Error('Struktur halaman PDF tidak valid.');

  const placeholder = doc.createComment('pdf-page-placeholder');
  originalParent.replaceChild(placeholder, page);

  let moving = page;
  let ancestor = originalParent;

  // Preserve ancestor classes (e.g. combined-part-1/2/3) while moving
  // only this page to the top of the render viewport.
  while (ancestor && ancestor !== doc.body) {
    const wrapper = ancestor.cloneNode(false);
    wrapper.appendChild(moving);
    moving = wrapper;
    ancestor = ancestor.parentElement;
  }

  // Give the renderer an A4-sized outer box even when a special page uses
  // a narrower inner sheet (for example, premium product worksheets).
  const renderRoot = doc.createElement('div');
  renderRoot.className = 'pdf-a4-render-root';
  renderRoot.style.cssText = 'width:210mm;min-height:297mm;margin:0 auto;padding:0;background:#fff;box-sizing:border-box;display:block';
  renderRoot.appendChild(moving);
  doc.body.insertBefore(renderRoot, doc.body.firstChild);

  return {
    target: renderRoot,
    restore: () => {
      if (placeholder.parentNode) placeholder.parentNode.replaceChild(page, placeholder);
      renderRoot.remove();
    }
  };
}

function canvasHasVisibleContent(canvas) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context || !canvas.width || !canvas.height) return false;

  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const step = 8;
  let visibleSamples = 0;

  for (let y = 0; y < canvas.height; y += step) {
    for (let x = 0; x < canvas.width; x += step) {
      const offset = (y * canvas.width + x) * 4;
      if (pixels[offset + 3] > 0 &&
          (pixels[offset] < 248 || pixels[offset + 1] < 248 || pixels[offset + 2] < 248)) {
        visibleSamples++;
        if (visibleSamples >= 4) return true;
      }
    }
  }
  return false;
}

function createLoadingPage(win) {
  win.document.open();
  win.document.write(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Menyusun PDF</title>
  <style>
    html,body{margin:0;padding:0;width:100%;height:100%;background:#fff;font:15px Arial,sans-serif;color:#17365d}
    #pdf-render-frame{position:fixed;left:0;top:0;width:794px;height:1123px;border:0;z-index:0;background:#fff}
    #pdf-status-overlay{position:fixed;inset:0;z-index:9999;display:flex;align-items:flex-start;justify-content:center;padding:48px 18px;background:#fff;box-sizing:border-box}
    #pdf-status-card{width:100%;max-width:560px;padding:26px 22px;border:1px solid #dbe4ef;border-radius:12px;text-align:center;background:#fff;box-sizing:border-box}
    #pdf-status-title{display:block;margin:0 0 10px;font-size:18px;font-weight:700}
    #pdf-status-detail{margin:0;color:#52657d;line-height:1.55}
  </style>
</head>
<body>
  <div id="pdf-status-overlay">
    <div id="pdf-status-card">
      <strong id="pdf-status-title">Menyiapkan mesin PDF...</strong>
      <p id="pdf-status-detail">Isi dokumen sedang disiapkan tanpa menampilkan halaman HTML.</p>
    </div>
  </div>
</body>
</html>`);
  win.document.close();
}

export async function renderDocumentPdf(win, sourceHtml) {
  if (!win || win.closed) throw new Error('Tab PDF sudah tertutup.');
  if (typeof sourceHtml !== 'string' || !sourceHtml.trim()) {
    throw new Error('Isi dokumen untuk PDF kosong.');
  }

  createLoadingPage(win);
  let frame = null;

  try {
    showStatus(win, 'Menyiapkan mesin PDF...', 'Memuat halaman dokumen dan pustaka PDF.');

    frame = win.document.createElement('iframe');
    frame.id = 'pdf-render-frame';
    frame.setAttribute('aria-hidden', 'true');
    frame.title = 'Area render PDF';
    win.document.body.insertBefore(frame, win.document.getElementById('pdf-status-overlay'));

    const frameWindow = frame.contentWindow;
    const doc = frame.contentDocument;
    if (!frameWindow || !doc) throw new Error('Area render PDF tidak dapat dibuka.');

    const frameLoaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
    doc.open();
    doc.write(sourceHtml);
    doc.close();

    if (doc.readyState !== 'complete') {
      await Promise.race([
        frameLoaded,
        new Promise((_, reject) => win.setTimeout(
          () => reject(new Error('Halaman sumber terlalu lama dimuat. Periksa koneksi internet.')),
          45000
        ))
      ]);
    }

    if (doc.fonts?.ready) await doc.fonts.ready;
    if (frameWindow.__pdfAttachmentReady) {
      showStatus(win, 'Menyiapkan lampiran...', 'Memuat lampiran PDF, foto, tanda tangan, dan stempel.');
      await frameWindow.__pdfAttachmentReady;
    } else if (doc.querySelector('.pdf-attachment-source')) {
      throw new Error('Mesin lampiran PDF belum siap. Tutup tab lalu ulangi cetak.');
    }
    await waitForImages(doc, frameWindow);

    // Match print media: remove browser-preview margins/shadows but retain the
    // source document's typography, page structure, and all content styles.
    const printOverride = doc.createElement('style');
    printOverride.id = 'pdf-export-print-override';
    printOverride.textContent = `
      @media screen {
        html,body{margin:0!important;padding:0!important;background:#fff!important}
        body{overflow:visible!important}
        .page{margin:0 auto!important;box-shadow:none!important}
         .page.premium-work-page{margin:0 auto!important}\n        .pdf-a4-render-root{width:210mm!important;min-height:297mm!important;margin:0 auto!important;padding:0!important;background:#fff!important;box-sizing:border-box!important}
      }`;
    doc.head.appendChild(printOverride);

    showStatus(win, 'Memuat mesin pembuat PDF...', 'Menyiapkan HTML Canvas dan jsPDF di dalam halaman dokumen.');
    await loadScript(doc, HTML2CANVAS_URLS, 'Mesin HTML Canvas');
    await loadScript(doc, JSPDF_URLS, 'Mesin PDF');

    const html2canvas = frameWindow.html2canvas;
    const JsPDF = frameWindow.jspdf?.jsPDF || frameWindow.jsPDF;
    if (typeof html2canvas !== 'function' || typeof JsPDF !== 'function') {
      throw new Error('Mesin HTML Canvas atau jsPDF tidak berhasil diinisialisasi.');
    }

    const pages = Array.from(doc.body.querySelectorAll('.page'))
      .filter(page => !page.parentElement?.closest('.page'));
    if (!pages.length) {
      throw new Error('Dokumen tidak memiliki bagian halaman (.page), sehingga PDF tidak dibuat.');
    }

    // Do not silently omit meaningful content that is outside a page wrapper.
    const unpaged = Array.from(doc.body.children).filter(element => {
      if (element.matches('script,style,#priority-attachments-anchor,.pdf-attachment-source')) return false;
      if (element.matches('.page') || element.querySelector('.page')) return false;
      return Boolean((element.textContent || '').trim() || element.querySelector('img,canvas,svg,table'));
    });
    if (unpaged.length) {
      throw new Error('Ada isi dokumen di luar susunan halaman A4. Cetak dibatalkan agar tidak ada isi yang hilang.');
    }

    const title = (doc.title || 'Dokumen_PBJ').replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\\s+/g, '_');
    const pdf = new JsPDF({
      unit: 'mm',
      format: 'a4',
      orientation: 'portrait',
      compress: true,
      putOnlyUsedFonts: true
    });
    pdf.setProperties({
      title: title || 'Dokumen_PBJ',
      subject: 'Dokumen Pengadaan Barang/Jasa',
      creator: 'Generator Dokumen PBJ'
    });

    const canvasOptions = {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: 794,
      windowHeight: 1123,
      scrollX: 0,
      scrollY: 0
    };

    let pagesAdded = 0;
    for (let index = 0; index < pages.length; index++) {
      if (win.closed) throw new Error('Tab PDF ditutup sebelum proses selesai.');
      showStatus(
        win,
        'Menyusun halaman ' + (index + 1) + ' dari ' + pages.length + '...',
        'Halaman dirender langsung menjadi gambar A4 lalu disusun ke PDF.'
      );

      const page = pages[index];
      const mounted = mountPageAtTop(doc, page);
      try {
        await waitForImages(mounted.target, frameWindow);
        const canvas = await html2canvas(mounted.target, canvasOptions);

        if (!canvasHasVisibleContent(canvas)) {
          throw new Error('Halaman ' + (index + 1) + ' terdeteksi kosong. PDF dihentikan agar hasil kosong tidak diberikan.');
        }

        // Make A4 pages directly from canvas images. This avoids converting
        // intermediary PDF byte arrays. This also avoids the NaN conversion
        // error seen with the previous PDF merge step on mobile browsers.
        const a4SliceHeight = Math.max(1, Math.round(canvas.width * 297 / 210));
        const totalSlices = Math.ceil(canvas.height / a4SliceHeight);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Kanvas halaman ' + (index + 1) + ' tidak dapat dibaca.');

        for (let sliceIndex = 0; sliceIndex < totalSlices; sliceIndex++) {
          const sourceY = sliceIndex * a4SliceHeight;
          const sliceHeight = Math.min(a4SliceHeight, canvas.height - sourceY);
          if (sliceHeight <= 0) continue;

          const slice = doc.createElement('canvas');
          slice.width = canvas.width;
          slice.height = sliceHeight;
          const sliceContext = slice.getContext('2d');
          if (!sliceContext) throw new Error('Kanvas potongan halaman PDF tidak dapat dibuat.');
          sliceContext.fillStyle = '#ffffff';
          sliceContext.fillRect(0, 0, slice.width, slice.height);
          sliceContext.drawImage(canvas, 0, sourceY, canvas.width, sliceHeight, 0, 0, slice.width, sliceHeight);

          let imageData;
          try {
            imageData = slice.toDataURL('image/jpeg', 0.96);
          } catch (error) {
            throw new Error('Gagal membaca gambar halaman ' + (index + 1) + ': ' + (error?.message || error));
          }
          if (!imageData || !imageData.startsWith('data:image/jpeg;base64,')) {
            throw new Error('Gambar hasil render halaman ' + (index + 1) + ' tidak valid.');
          }

          if (pagesAdded > 0) pdf.addPage('a4', 'portrait');
          const drawHeight = 297 * (sliceHeight / a4SliceHeight);
          pdf.addImage(imageData, 'JPEG', 0, 0, 210, drawHeight, undefined, 'FAST');
          pagesAdded++;
          slice.width = 1;
          slice.height = 1;
        }

        // Release each large canvas before moving to the next document page.
        canvas.width = 1;
        canvas.height = 1;
      } finally {
        mounted.restore();
      }
    }

    if (!pagesAdded) {
      throw new Error('PDF tidak memiliki halaman yang berhasil dirender.');
    }

    showStatus(win, 'Menyimpan PDF...', pagesAdded + ' halaman berhasil disusun.');
    const pdfBlob = pdf.output('blob');
    if (!pdfBlob ||
        typeof pdfBlob.size !== 'number' ||
        typeof pdfBlob.arrayBuffer !== 'function' ||
        pdfBlob.size < 1000) {
      throw new Error('jsPDF tidak menghasilkan berkas PDF yang valid.');
    }

    const pdfBytes = new Uint8Array(await pdfBlob.arrayBuffer());
    if (pdfBytes.length < 5 ||
        pdfBytes[0] !== 0x25 ||
        pdfBytes[1] !== 0x50 ||
        pdfBytes[2] !== 0x44 ||
        pdfBytes[3] !== 0x46 ||
        pdfBytes[4] !== 0x2D) {
      throw new Error('Hasil akhir tidak memiliki tanda berkas PDF yang valid.');
    }

    const finalBlob = new win.Blob([pdfBytes], { type: 'application/pdf' });
    const objectUrl = win.URL.createObjectURL(finalBlob);
    frame.remove();
    frame = null;
    win.location.replace(objectUrl);
  } catch (error) {
    frame?.remove();
    const message = String(error?.message || error);
    showStatus(win, 'Gagal membuat PDF', message + ' Tutup tab ini, periksa koneksi, lalu coba cetak kembali.');
    const heading = win.document.getElementById('pdf-status-title');
    const detail = win.document.getElementById('pdf-status-detail');
    if (heading) heading.style.color = '#a12424';
    if (detail) detail.style.color = '#8b2525';
    console.error('PDF generation error:', error);
    return false;
  }
}
