import { toImages } from './files.js';
import { ocr } from './ocr.js';
import { useState } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';

const TYPES = ['Auto detect', 'Aadhaar', 'PAN', 'Voter ID', 'Driving Licence', 'Passport', 'Other'];
const PROVIDERS = {
  free: 'Free, on this device', claude: 'Claude', openai: 'OpenAI', gemini: 'Gemini', openrouter: 'OpenRouter free models',
};
const NOTES = {
  free: 'No key needed and your files stay in this browser. For Aadhaar, include a sharp view of the large QR code. First use downloads the models.',
  gemini: 'On Gemini\u2019s free tier, Google may use uploads and people may review them. Do not send real IDs on a free key.',
  openrouter: 'Free providers may log or train on uploads. Do not send real IDs.',
};

export default function App() {
  const [type, setType] = useState(TYPES[0]);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState('');
  const [provider, setProvider] = useState('free');
  const [key, setKey] = useState('');
  const [models, setModels] = useState([]);
  const [model, setModel] = useState('');
  const [progress, setProgress] = useState(0);

  async function api(payload) {
    const res = await fetch('/api/extract', { method: 'POST', headers: { 'content-type': 'application/json', 'x-user-key': key.trim() }, body: JSON.stringify({ provider, ...payload }) });
    const json = await res.json().catch(() => ({ error: `Server error (${res.status}).` }));
    if (!res.ok) throw new Error(json.error);
    return json;
  }

  async function loadModels() {
    setBusy(true); setError('');
    try {
      const { models: list } = await api({ action: 'models' });
      if (!list.length) throw new Error('No usable models found for this key.');
      setModels(list); setModel(list.find((m) => /sonnet|flash|mini/.test(m)) || list[0]);
    } catch (e) { setError(e.message); }
    setBusy(false);
  }
  const choose = (p) => { setProvider(p); setKey(''); setModels([]); setModel(''); setResult(null); setError(''); };

  const pick = (list) => {
    const ok = [...list].filter((f) => /^(image\/(jpeg|png)|application\/pdf)$/.test(f.type));
    setError(ok.length < list.length ? 'Only JPG, PNG and PDF files can be read.' : '');
    setFiles(ok.slice(0, 2)); setResult(null);
  };

  async function extract() {
    setBusy(true); setError(''); setResult(null);
    try {
      const images = await toImages(files, provider === 'free' ? 2600 : 1600);
      if (provider === 'free') setResult(await ocr(images, setProgress));
      else {
        if (images.join('').length > 4_200_000) throw new Error('Files are too large. Upload fewer pages.');
        setResult(await api({ type, model, images }));
      }
    } catch (e) { setError(e.message); }
    setBusy(false);
  }

  async function copy(text, key) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key); setTimeout(() => setCopied(''), 1400);
    } catch { setError('Copy was blocked. Select the text and copy it manually.'); }
  }

  const edit = (i, value) => setResult((r) => ({ ...r, fields: r.fields.map((f, j) => (j === i ? { ...f, value } : f)) }));
  const reset = () => { setFiles([]); setResult(null); setError(''); };

  return (
    <MotionConfig reducedMotion="user">
      <main>
        <h1>DocLift</h1>
        <p>Upload an ID document and copy the details you need. Nothing is saved by this app.</p>
        <div className="layout">
        <div className="panel">
        <div className="model">
          <label>Read with
            <select value={provider} disabled={busy} onChange={(e) => choose(e.target.value)}>
              {Object.entries(PROVIDERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          {provider !== 'free' && (<>
            <label>API key
              <input type="password" autoComplete="off" value={key} placeholder="Paste your key" onChange={(e) => { setKey(e.target.value); setModels([]); setModel(''); }} />
            </label>
            <button disabled={!key.trim() || busy} onClick={loadModels}>Load models</button>
            {models.length > 0 && <label>Model
              <select value={model} onChange={(e) => setModel(e.target.value)}>{models.map((m) => <option key={m}>{m}</option>)}</select>
            </label>}
          </>)}
          {NOTES[provider] && <small>{NOTES[provider]}</small>}
        </div>
        <div className="types">
          {TYPES.map((t) => (
            <button key={t} className={t === type ? 'on' : ''} onClick={() => setType(t)}>{t}</button>
          ))}
        </div>
        <label className="drop" onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files); }}>
          <input type="file" multiple accept="image/jpeg,image/png,application/pdf"
            onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
          <strong>{files.length ? files.map((f) => f.name).join(', ') : 'Choose or drop files'}</strong>
          <span>JPG, PNG or PDF. Select front and back together.</span>
          {busy && <motion.i className="beam" animate={{ top: ['0%', '96%', '0%'] }} transition={{ repeat: Infinity, duration: 1.8 }} />}
        </label>
        <div className="actions">
          <motion.button whileTap={{ scale: 0.96 }} className="go" disabled={!files.length || busy || (provider !== 'free' && !model)} onClick={extract}>
            {busy ? (provider === 'free' && progress ? `Reading ${progress}%` : 'Reading document…') : 'Extract details'}
          </motion.button>
          {files.length > 0 && !busy && <button onClick={reset}>Clear</button>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        </div>
        <div className="output">
        {!result && <p className="empty">Extracted details will appear here.</p>}
        <AnimatePresence>
          {result && (
            <motion.section initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
              <header>
                <h2>{result.documentType}</h2>
                <button onClick={() => copy(result.fields.filter((f) => f.value).map((f) => `${f.label}: ${f.value}`).join('\n'), 'all')}>
                  {copied === 'all' ? 'Copied' : 'Copy all'}
                </button>
              </header>
              <p>Check each value against the document before using it.</p>
              {result.fields.map((f, i) => (
                <motion.div className="row" key={f.label} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}>
                  <label>{f.label}{f.label === 'All text read'
                    ? <textarea rows="8" value={f.value} onChange={(e) => edit(i, e.target.value)} />
                    : <input value={f.value} placeholder="Not found" onChange={(e) => edit(i, e.target.value)} />}</label>
                  <button disabled={!f.value} onClick={() => copy(f.value, f.label)}>{copied === f.label ? 'Copied' : 'Copy'}</button>
                </motion.div>
              ))}
            </motion.section>
          )}
        </AnimatePresence>
        </div>
        </div>
      </main>
    </MotionConfig>
  );
}
