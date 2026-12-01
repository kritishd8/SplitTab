# SplitTab

<div align="center">
  <img src="icons/SplitTab.png" alt="SplitTab logo" width="120" height="120">

  **Split bills fast. No login, no drama.**

  A privacy-first React PWA for splitting a bill in person.
</div>

## Features

- Add items manually or scan a receipt with on-device OCR.
- Crop the receipt before scanning, remove incorrect detected rows, and review detected tax/service charges before importing.
- Use VAT and service charges as percentages or fixed amounts.
- Assign whole, fractional, or custom quantities to each person; `/` distributes an item across everyone while keeping the total exact to two decimals.
- See per-person totals, copy a text summary, or download a clean PDF receipt.
- Install as a PWA on mobile for quick, offline bill splitting. The first OCR scan needs an internet connection to download its English recognition model; later scans can use the cached model offline.

## Use it

Open [SplitTab](https://kritishdhakal.com.np/SplitTab/) in a browser. On a phone or tablet, the app offers installation on entry; on iPhone/iPad, use Safari’s **Share → Add to Home Screen**.

## Local development

```bash
git clone https://github.com/kritishd8/SplitTab.git
cd SplitTab
npm install
npm run dev
```

Open the URL printed by Vite. Build the production bundle with:

```bash
npm run build
```

## Architecture

```
SplitTab/
├── src/
│   ├── main.jsx           # React application and bill-splitting UI
│   ├── receiptScanner.js  # Tesseract OCR parsing and receipt heuristics
│   └── cropImage.js       # Client-side receipt crop export
├── style.css              # Shared visual system and responsive styles
├── service-worker.js      # Offline app-shell and runtime caching
├── manifest.json          # PWA metadata
├── .github/workflows/     # GitHub Pages deployment workflow
└── vite.config.js         # Vite + React configuration
```

## Deployment

Pushes to `main` run the GitHub Actions workflow in `.github/workflows/deploy-pages.yml`, which builds the app and deploys it to GitHub Pages.
