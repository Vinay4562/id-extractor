# DocLift
Extracts details from Indian ID documents (JPG, PNG, PDF).

## Deploy
Push this folder to GitHub, import it in Vercel (framework: Vite), Deploy. No environment variables.

## Models
- Free, on this device: Aadhaar QR (zxing-wasm) and PaddleOCR, with Tesseract as backup. No key. The QR signature is not verified.
- Claude, OpenAI, Gemini, OpenRouter free: paste your key, press Load models, pick one that reads images.

Keys are held only in the open page and pass through `/api/extract` without being stored.
Local run: `npm install`, then `npx vercel dev`.

## Saved keys (required setting)
In Vercel add `COOKIE_SECRET` (any long random text, 32+ characters), then redeploy.
Keys are saved per browser in an encrypted HttpOnly cookie, for up to 400 days from last use.
