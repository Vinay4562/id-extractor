# DocLift
Extracts details from Indian ID documents (JPG, PNG, PDF).

## Deploy
Push this folder to GitHub, import it in Vercel (framework: Vite), Deploy. No environment variables.

## Models
- Free, on this device: Tesseract OCR, no key. The OCR engine is downloaded on first use.
- Claude, OpenAI, Gemini, OpenRouter free: paste your key, press Load models, pick one that reads images.

Keys are held only in the open page and pass through `/api/extract` without being stored.
Local run: `npm install`, then `npx vercel dev`.
"# id-extractor" 
