# TalkBoard

A communication app that installs on any device with a modern browser (iPhone, iPad, Android, Windows, Mac, Chromebook). No accounts, no server, no per-use costs.

- **Talk**: large tap-to-speak buttons in categories (Basics, Needs, Feelings, Questions, Chat, ★ My phrases). An optional sentence-builder mode lets you tap words, then speak the whole sentence.
- **Type**: type anything and it's spoken aloud. You can save it as a button or show it full screen.
- **Describe**: take or choose a photo and it's described out loud, including any text in it.
- **Settings**: voice, speed, button size, high contrast.

## Photo descriptions run on the device

Describe uses the Florence-2 vision model (`onnx-community/Florence-2-base-ft`) through Transformers.js, running in the browser:
- The first use needs a **one-time download**: about 360 MB on devices with WebGPU, or about 280 MB on the CPU fallback. The browser caches it, and after that descriptions work **offline and free**.
- Speed: a few seconds per photo with WebGPU (recent iPhone/iPad, Chrome, Edge); around 40+ seconds on the CPU fallback.
- Limits: it can't answer free-form questions, and descriptions are simpler and less reliable than a large cloud model (for example, it can get colours wrong).

Talk, Type and Describe (after its download) all work offline.

## Run locally

```
cd TalkBoard/public
python3 -m http.server 8000
```
Then open http://localhost:8000.

## Put it online so any device can install it

Install, offline mode and fast (WebGPU) descriptions all **require HTTPS**. Upload the `public` folder as-is (no build step) to any static host:
- **GitHub Pages**: push the folder to a repo, then Settings → Pages.
- **Netlify / Cloudflare Pages**: drag and drop the folder.

Then on each device open the URL and:
- **iPhone/iPad (Safari)**: Share → Add to Home Screen
- **Android / Windows / Mac (Chrome or Edge)**: menu → Install app

After changing any file, bump `VERSION` in `public/sw.js` so installed copies update.

## Look and lettering

- The app uses Michael's own lettering font, "LucidSoup Hand". Put the file at `public/fonts/LucidSoupHand.woff2`. Then bump `VERSION` in `public/sw.js`.
- If the font file is not there, the app uses the system font. The app still installs and works offline.
- `public/hand.css` gives the hand-drawn pen outlines and redraws the select, slider and check boxes.
- High contrast mode keeps straight, strong outlines.
