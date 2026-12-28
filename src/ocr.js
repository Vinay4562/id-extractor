// Free mode, all in the browser: Aadhaar QR (zxing) + PaddleOCR, with Tesseract as backup.
const STATES = 'Andhra Pradesh|Arunachal Pradesh|Assam|Bihar|Chhattisgarh|Goa|Gujarat|Haryana|Himachal Pradesh|Jharkhand|Karnataka|Kerala|Madhya Pradesh|Maharashtra|Manipur|Meghalaya|Mizoram|Nagaland|Odisha|Punjab|Rajasthan|Sikkim|Tamil Nadu|Telangana|Tripura|Uttar Pradesh|Uttarakhand|West Bengal|Delhi|Jammu and Kashmir|Ladakh|Puducherry|Chandigarh';
const blobOf = async (b64) => (await fetch(`data:image/jpeg;base64,${b64}`)).blob();
const splitName = (n = '') => { const p = n.trim().split(/\s+/); return p.length > 1 ? { 'First Name': p.slice(0, -1).join(' '), 'Last Name': p.at(-1) } : { 'First Name': p[0] }; };

let paddle;
async function paddleLines(images) {
  const { PaddleOCR } = await import('@paddleocr/paddleocr-js');
  paddle ||= PaddleOCR.create({
    textDetectionModelName: 'PP-OCRv5_mobile_det', textRecognitionModelName: 'PP-OCRv5_mobile_rec',
    ortOptions: { backend: 'wasm', wasmPaths: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/', numThreads: 1 },
  }).catch((e) => { paddle = null; throw e; });
  const engine = await paddle;
  const lines = [];
  for (const b64 of images) {
    const [result] = await engine.predict(await blobOf(b64));
    const items = result.items.map((i) => ({ t: i.text, x: i.poly[0][0] ?? i.poly[0].x, y: i.poly[0][1] ?? i.poly[0].y }));
    items.sort((a, b) => (Math.abs(a.y - b.y) < 12 ? a.x - b.x : a.y - b.y));
    lines.push(...items.map((i) => i.t.trim()));
  }
  return lines;
}

async function tesseractLines(images) {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  let text = '';
  for (const b64 of images) text += (await worker.recognize(await blobOf(b64))).data.text + '\n';
  await worker.terminate();
  return text.split('\n').map((l) => l.trim()).filter(Boolean);
}

async function aadhaarQr(images) {
  const { readBarcodes } = await import('zxing-wasm/reader');
  for (const b64 of images) {
    const [code] = await readBarcodes(await blobOf(b64), { formats: ['QRCode'], tryHarder: true });
    const text = code?.text || '';
    if (text.includes('PrintLetterBarcodeData')) { // older QR
      const a = new DOMParser().parseFromString(text, 'text/xml').documentElement;
      const g = (k) => a.getAttribute(k) || '';
      return { ...splitName(g('name')), Gender: g('gender'), 'Date of Birth': g('dob') || g('yob'), 'Aadhaar Number': g('uid'),
        'House No': g('house'), Street: g('street'), Locality: g('loc') || g('lm'), City: g('vtc'), District: g('dist'), State: g('state'), 'PIN Code': g('pc') };
    }
    if (!/^\d{500,}$/.test(text)) continue; // secure QR: a big number holding gzipped text
    let hex = BigInt(text).toString(16); if (hex.length % 2) hex = '0' + hex;
    const bytes = Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const raw = new Uint8Array(await new Response(stream).arrayBuffer());
    const parts = new TextDecoder('iso-8859-1').decode(raw.slice(0, 2000)).split('ÿ');
    const [, , name, dob, gender, , district, landmark, house, loc, pin, , state, street, , vtc] = parts.slice(/^V\d/.test(parts[0]) ? 1 : 0);
    return { ...splitName(name), Gender: { M: 'Male', F: 'Female' }[gender] || gender, 'Date of Birth': dob,
      'House No': house, Street: street, Locality: loc || landmark, City: vtc, District: district, State: state, 'PIN Code': pin };
  }
  return null;
}

function address(lines) {
  const start = lines.findIndex((l) => /address|^[SDWC]\/O/i.test(l));
  if (start < 0) return {};
  let block = lines.slice(start, start + 8).join(', ').replace(/^.*?address\s*[:\-]?/i, '');
  const pin = block.match(/\b[1-9]\d{2}\s?\d{3}\b/);
  if (pin) block = block.slice(0, pin.index);
  const state = block.match(new RegExp(STATES, 'i'))?.[0] || '';
  const parts = block.replace(state, '').split(',').map((p) => p.replace(/^[\s\-:]+|[\s\-:]+$/g, '')).filter((p) => p && !/^[SDWC]\/O/i.test(p));
  const take = (re) => { const i = parts.findIndex((p) => re.test(p)); return i < 0 ? '' : parts.splice(i, 1)[0]; };
  const house = take(/^(h\.?\s?no|flat|door|plot)|^\d+[-/]/i), street = take(/road|street|lane|\brd\b|marg|gali/i);
  const district = parts.pop() || '', city = parts.pop() || district;
  return { 'House No': house, Street: street, Locality: parts.join(', '), City: city, District: district, State: state, 'PIN Code': pin?.[0].replace(/\s/g, '') || '' };
}

function parse(lines) {
  const text = lines.join('\n');
  const get = (re) => text.match(re)?.[1]?.trim() || '';
  const after = (re) => { // value on the label's line or the next one
    const i = lines.findIndex((l) => re.test(l));
    if (i < 0) return '';
    return lines[i].replace(re, '').replace(/^[^A-Za-z]+/, '') || lines[i + 1] || '';
  };
  const mrz = lines.map((l) => l.replace(/\s/g, '').toUpperCase());
  const m1 = mrz.find((l) => /^P[<A-Z]IND/.test(l)), m2 = mrz.find((l) => /^[A-Z]\d{7}<?\d?IND\d{6}/.test(l));
  const type = m1 || m2 || /passport/i.test(text) ? 'Passport' : /income\s*tax|permanent\s*account/i.test(text) ? 'PAN'
    : /election|elector/i.test(text) ? 'Voter ID' : /driving|licen[cs]e/i.test(text) ? 'Driving Licence'
    : /aadhaar|\b\d{4}\s\d{4}\s\d{4}\b/i.test(text) ? 'Aadhaar' : 'Document';
  const dates = text.match(/\b\d{2}[/-]\d{2}[/-]\d{4}\b/g) || [];
  const f = {
    'Date of Birth': get(/(?:DOB|Birth)\D{0,25}(\d{2}[/-]\d{2}[/-]\d{4})/i) || dates[0] || '',
    Gender: get(/\b(female|male|transgender)\b/i),
  };
  let name = after(/^(elector'?s\s*)?name\b\s*[:\-]?/i);
  if (type === 'Aadhaar') {
    const i = lines.findIndex((l) => /DOB|Birth/i.test(l));
    name = lines.slice(0, Math.max(i, 0)).reverse().find((l) => /^[A-Z][A-Za-z .]{2,}$/.test(l) && !/government|india/i.test(l)) || '';
    f['Aadhaar Number'] = get(/\b(\d{4}\s?\d{4}\s?\d{4})\b(?!\s?\d)/);
  }
  Object.assign(f, splitName(name));
  if (type === 'PAN') Object.assign(f, { "Father's Name": after(/father'?s?\s*name/i), 'PAN Number': get(/\b([A-Z]{5}\d{4}[A-Z])\b/) });
  if (type === 'Voter ID') Object.assign(f, { "Relative's Name": after(/(father|husband|mother)'?s?\s*name\s*[:\-]?/i), 'EPIC Number': get(/\b([A-Z]{3}\d{7})\b/) });
  if (type === 'Driving Licence') Object.assign(f, { 'Licence Number': get(/\b([A-Z]{2}[- ]?\d{2}[- ]?(?:19|20)\d{2}[- ]?\d{7})\b/), 'Valid Till': get(/valid\D{0,25}(\d{2}[/-]\d{2}[/-]\d{4})/i) });
  if (type === 'Passport') {
    f['Passport Number'] = m2?.slice(0, 8) || get(/\b([A-Z]\d{7})\b/);
    if (m1) { const [last, first = ''] = m1.slice(5).split('<<'); Object.assign(f, { 'Last Name': last.replace(/</g, ' '), 'First Name': first.replace(/</g, ' ').trim() }); }
    const m = m2?.match(/IND(\d{6})\d([MF])(\d{6})/);
    if (m) {
      const date = (s, century) => `${s.slice(4)}/${s.slice(2, 4)}/${century || (+s.slice(0, 2) > 26 ? '19' : '20')}${s.slice(0, 2)}`;
      Object.assign(f, { 'Date of Birth': date(m[1]), Gender: m[2] === 'M' ? 'Male' : 'Female', 'Expiry Date': date(m[3], '20') });
    }
  }
  if (type !== 'PAN') Object.assign(f, address(lines));
  return { type, f };
}

export async function ocr(images, onProgress) {
  onProgress(10);
  const qr = await aadhaarQr(images).catch(() => null);
  onProgress(30);
  const lines = await paddleLines(images).catch((e) => { console.warn('PaddleOCR failed', e); return tesseractLines(images); });
  const { type, f } = parse(lines);
  for (const [k, v] of Object.entries(qr || {})) if (v) f[k] = v; // QR beats OCR
  const order = ['First Name', 'Last Name', 'Gender', 'Date of Birth'];
  const fields = [...new Set([...order, ...Object.keys(f)])].map((label) => ({ label, value: f[label] || '' }));
  fields.push({ label: 'All text read', value: lines.join('\n') });
  return { documentType: qr ? 'Aadhaar (read from QR)' : type, fields };
}
