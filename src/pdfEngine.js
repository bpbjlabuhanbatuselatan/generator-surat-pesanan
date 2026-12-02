const HTML2PDF_URLS = [
  'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.3/html2pdf.bundle.min.js',
  'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.3/dist/html2pdf.bundle.min.js'
];
const PDFLIB_URLS = [
  'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js',
  'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js'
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

    showStatus(win, 'Memuat mesin pembuat PDF...', 'Menyiapkan render halaman A4 satu per satu agar tidak menghasilkan halaman kosong.');
    await loadScript(doc, HTML2PDF_URLS, 'Mesin pembuat PDF');
    await loadScript(doc, PDFLIB_URLS, 'Pustaka penggabung PDF');

    const html2pdf = frameWindow.html2pdf;
    const PDFDocument = frameWindow.PDFLib?.PDFDocument;
    if (typeof html2pdf !== 'function' || !PDFDocument) {
      throw new Error('Mesin PDF berhasil dimuat sebagian, tetapi tidak dapat dijalankan.');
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

    const mergedPdf = await PDFDocument.create();
    const title = (doc.title || 'Dokumen_PBJ').replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '_');
    mergedPdf.setTitle(title || 'Dokumen_PBJ');
    mergedPdf.setSubject('Dokumen Pengadaan Barang/Jasa');

    const options = {
      margin: 0,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        windowWidth: 794,
        windowHeight: 1123,
        scrollX: 0,
        scrollY: 0
      },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait', compress: true },
      pagebreak: { mode: [] }
    };

    let pagesAdded = 0;
    for (let index = 0; index < pages.length; index++) {
      if (win.closed) throw new Error('Tab PDF ditutup sebelum proses selesai.');
      showStatus(
        win,
        'Menyusun halaman ' + (index + 1) + ' dari ' + pages.length + '...',
        'Setiap halaman dirender terpisah untuk mencegah PDF kosong atau terpotong.'
      );

      const page = pages[index];
      const mounted = mountPageAtTop(doc, page);
      try {
        await waitForImages(page, frameWindow);
        const worker = html2pdf().set(options).from(mounted.target).toCanvas();
        const canvas = await worker.get('canvas');

        if (!canvasHasVisibleContent(canvas)) {
          throw new Error('Halaman ' + (index + 1) + ' terdeteksi kosong. PDF dihentikan agar hasil kosong tidak diberikan.');
        }

        const partBlob = await worker.toPdf().outputPdf('blob');

        // html2pdf runs inside the render iframe. A Blob created in that
        // iframe belongs to a different JavaScript realm, so instanceof
        // Blob in the parent page can incorrectly reject a perfectly valid
        // PDF. Validate the Blob by its cross-realm-safe interface instead.
        if (!partBlob ||
            typeof partBlob.size !== 'number' ||
            typeof partBlob.arrayBuffer !== 'function') {
          const type = partBlob && typeof partBlob.type === 'string' ? partBlob.type : 'unknown';
          const constructorName = partBlob?.constructor?.name || typeof partBlob;
          throw new Error(
            'Mesin PDF tidak menghasilkan data Blob yang valid pada halaman ' +
            (index + 1) + ' (tipe: ' + type + ', objek: ' + constructorName + ').'
          );
        }
        if (partBlob.size < 1000) {
          throw new Error(
            'Ukuran PDF halaman ' + (index + 1) + ' terlalu kecil (' +
            partBlob.size + ' byte). Render dihentikan agar PDF kosong tidak diberikan.'
          );
        }

        const partBytes = new Uint8Array(await partBlob.arrayBuffer());
        if (partBytes.length < 5 ||
            partBytes[0] !== 0x25 ||
            partBytes[1] !== 0x50 ||
            partBytes[2] !== 0x44 ||
            partBytes[3] !== 0x46 ||
            partBytes[4] !== 0x2D) {
          throw new Error('Hasil render halaman ' + (index + 1) + ' bukan berkas PDF yang valid.');
        }
        const partPdf = await PDFDocument.load(partBytes);
        const copiedPages = await mergedPdf.copyPages(partPdf, partPdf.getPageIndices());
        copiedPages.forEach(pdfPage => mergedPdf.addPage(pdfPage));
        pagesAdded += copiedPages.length;

        // Release each large canvas before moving to the next page.
        canvas.width = 1;
        canvas.height = 1;
        if (worker.prop) worker.prop.canvas = null;
      } finally {
        mounted.restore();
      }
    }

    if (!pagesAdded || mergedPdf.getPageCount() !== pagesAdded) {
      throw new Error('PDF tidak lengkap. Tidak ada file kosong yang akan dibuka.');
    }

    showStatus(win, 'Menyimpan PDF...', pagesAdded + ' halaman berhasil disusun.');
    const pdfBytes = await mergedPdf.save({ useObjectStreams: true });
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    if (blob.size < 1000) throw new Error('File PDF akhir kosong atau tidak valid.');

    const objectUrl = URL.createObjectURL(blob);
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
