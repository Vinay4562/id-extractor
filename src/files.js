// Turns images and PDFs into resized JPEGs (base64).
function toJpeg(source, w, h, max) {
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = w * s; c.height = h * s;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82).split(',')[1];
}

export async function toImages(files, max = 1600) {
  const out = [];
  for (const file of files) {
    if (file.type !== 'application/pdf') {
      const img = await createImageBitmap(file);
      out.push(toJpeg(img, img.width, img.height, max));
      continue;
    }
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
    task.onPassword = (update) => {
      const box = window.prompt('This PDF is locked. Enter its password:');
      if (box === null) task.destroy(); else update(box);
    };
    const pdf = await task.promise;
    for (let n = 1; n <= Math.min(pdf.numPages, 2); n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: max > 1600 ? 3 : 2 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width; canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      out.push(toJpeg(canvas, canvas.width, canvas.height, max));
    }
  }
  return out.slice(0, 4);
}
