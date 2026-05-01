# ATS Resume Builder

A local browser app that accepts a PDF resume, extracts text in the browser, and converts it into a clean ATS-oriented resume layout.

## Run

```powershell
npm run start
```

Open:

```text
http://127.0.0.1:5173/
```

PDF extraction uses the vendored Mozilla PDF.js files in `vendor/pdfjs`, so uploads work on static hosts like Netlify. The resume content is processed in the browser and can be edited before exporting. The PDF export is generated directly by the app, so it does not include browser print headers or footers.

The resume template selector unlocks after content is added. Templates are intentionally single-column and ATS-safe.

## Netlify

Deploy the project root. No build command is required.
