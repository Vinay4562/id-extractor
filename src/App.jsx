import { toImages } from './files.js';
import { ocr } from './ocr.js';
import { useState, useEffect } from 'react';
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

const remember = (k, v) => {
  try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; }
};

export default function App() {
  const [type, setType] = useState(TYPES[0]);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState('');
  const [provider, setProvider] = useState(() => remember('provider') || 'free');
  const [key, setKey] = useState('');
  const [models, setModels] = useState([]);
  const [model, setModel] = useState('');
  const [progress, setProgress] = useState(0);
  const [hasKey, setHasKey] = useState(false);
  const [editing, setEditing] = useState(false);
  const [shared, setShared] = useState(false);
  const [locked, setLocked] = useState(false);
  const [code, setCode] = useState('');

  async function api(payload) {
    const res = await fetch('/api/extract', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider, passcode: remember('passcode') || '', ...payload }) });
    const json = await res.json().catch(() => ({ error: `Server error (${res.status}).` }));
    if (!res.ok) throw new Error(json.error);
    return json;
  }

  const useModels = (list) => {
    const last = remember(`model-${provider}`);
    setModels(list); setModel(list.includes(last) ? last : list.find((m) => /sonnet|flash|mini/.test(m)) || list[0] || '');
    if (!list.length) setError('No usable models found for this key.');
  };
  async function run(task) {
    setBusy(true); setError('');
    try { await task(); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  const check = () => run(async () => {
    const s = await api({ action: 'status' });
    setHasKey(s.saved); setShared(s.shared); setLocked(s.locked);
    if (s.saved || s.shared) useModels((await api({ action: 'models' })).models);
    else if (s.locked && code) setError('Wrong passcode.');
  });
  useEffect(() => { if (provider !== 'free') check(); }, [provider]);
  const saveKey = () => run(async () => {
    const { models: list } = await api({ action: 'saveKey', key });
    setKey(''); setHasKey(true); setEditing(false); useModels(list);
  });
  const deleteKey = () => run(async () => {
    await api({ action: 'deleteKey' });
    setKey(''); setHasKey(false); setEditing(false); setModels([]); setModel('');
    check();
  });
  const choose = (p) => { remember('provider', p); setProvider(p); setKey(''); setHasKey(false); setShared(false); setLocked(false); setEditing(false); setModels([]); setModel(''); setResult(null); setError(''); };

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
            {locked && !hasKey && (<>
              <label>Passcode for the shared key
                <input type="password" value={code} onChange={(e) => setCode(e.target.value)} />
              </label>
              <button disabled={!code || busy} onClick={() => { remember('passcode', code); check(); }}>Unlock</button>
            </>)}
            {shared && !hasKey && !editing ? (
              <div className="keyrow">
                <span>Using the shared key</span>
                <button onClick={() => setEditing(true)}>Use my own key</button>
              </div>
            ) : hasKey && !editing ? (
              <div className="keyrow">
                <span>API key saved ••••••••</span>
                <button disabled={busy} onClick={() => setEditing(true)}>Change key</button>
                <button disabled={busy} onClick={deleteKey}>Delete key</button>
              </div>
            ) : (<>
              <label>API key
                <input type="password" autoComplete="off" value={key} placeholder="Paste your key" onChange={(e) => setKey(e.target.value)} />
              </label>
              <div className="keyrow">
                <button disabled={!key.trim() || busy} onClick={saveKey}>Save key</button>
                {editing && <button onClick={() => { setEditing(false); setKey(''); }}>Cancel</button>}
              </div>
            </>)}
            {models.length > 0 && <label>Model
              <select value={model} onChange={(e) => { setModel(e.target.value); remember(`model-${provider}`, e.target.value); }}>{models.map((m) => <option key={m}>{m}</option>)}</select>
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
