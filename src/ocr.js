// Free mode: OCR in the browser. Nothing is uploaded.
export async function ocr(images, onProgress) {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, { logger: (m) => m.status === 'recognizing text' && onProgress(Math.round(m.progress * 100)) });
  let text = '';
  for (const b64 of images) text += (await worker.recognize(`data:image/jpeg;base64,${b64}`)).data.text + '\n';
  await worker.terminate();
  return parse(text);
}

function parse(text) {
  const get = (re) => (text.match(re)?.[1] || '').trim();
  const type = /passport/i.test(text) ? 'Passport' : /income tax|permanent account/i.test(text) ? 'PAN'
    : /election|elector/i.test(text) ? 'Voter ID' : /driving|licen[cs]e/i.test(text) ? 'Driving Licence'
    : /aadhaar|\b\d{4} \d{4} \d{4}\b/i.test(text) ? 'Aadhaar' : 'Document';
  const number = {
    Aadhaar: /\b(\d{4} \d{4} \d{4})\b/, PAN: /\b([A-Z]{5}\d{4}[A-Z])\b/, 'Voter ID': /\b([A-Z]{3}\d{7})\b/,
    Passport: /\b([A-Z]\d{7})\b/, 'Driving Licence': /\b([A-Z]{2}[- ]?\d{2}[- ]?\d{11})\b/,
  }[type];
  const fields = [
    ['ID Number', number ? get(number) : ''],
    ['Date of Birth', get(/(?:DOB|Birth)\D{0,20}(\d{2}[/-]\d{2}[/-]\d{4})/i)],
    ['Gender', get(/\b(female|male|transgender)\b/i)],
    ['PIN Code', get(/\b([1-9]\d{5})\b(?! \d)/)],
    ['First Name', ''], ['Last Name', ''], ['Address', ''],
    ['All text read', text.replace(/\n{2,}/g, '\n').trim()],
  ];
  return { documentType: type, fields: fields.map(([label, value]) => ({ label, value })) };
}
