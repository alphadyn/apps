# Contact Card Generator

**Live app:** [Open Contact Card Generator](https://alphadyn.github.io/apps/contact-card-generator/)

> Part of [Alphadyn Apps](../README.md) · [Browse the catalog](../index.html)

A static browser utility for creating downloadable vCard (.vcf) contact files and scannable QR codes. The app lives in `contact-card-generator/`; it needs no account or application server.

## Header logo

Select the header logo to reload the app's entry page. The current form and generated contact are not retained across the reload.

The logo, simplified favicon, and social preview share the live card's navy gradient, rounded card shape, and contact-detail layout. The social preview uses fictional sample details. After updating `ui-preview.svg`, regenerate the 1200 × 630 PNG with `resvg_py` and bump the social image URL version in `index.html` to encourage cache refreshes.

## Features

- Enter first, middle, and last name, organization, job title, phone numbers (mobile and work), email, website, address, birthday, and notes
- See the contact card preview update as you enter details
- Download the current card preview as a PNG image
- Upload a profile picture, which is resized and embedded directly in the vCard as a `PHOTO` property
- Generates vCard 3.0 output with escaped contact fields and folded property lines
- Preview the raw vCard content before downloading
- Download the contact as a `.vcf` file that can be imported into any contacts app
- Displays a QR code encoding the vCard so it can be scanned directly by a phone camera or QR reader
- Download the QR code as a PNG image
- Refined, responsive workspace with grouped fields, readable card typography, and a stacked layout on tablets and mobile
- Fluid desktop columns and adaptive form rows, with normal scrolling so download controls remain reachable even for long cards
- Keyboard-visible focus indicators and reduced-motion support

## Run locally

From the project root, go to the app folder and start a simple local server:

```bash
cd contact-card-generator
python3 -m http.server 8000
```

Then open this in a browser:

```text
http://localhost:8000/
```

## How to use

1. Fill in as many contact fields as you'd like (at least one is required); the contact card preview updates as you type.
2. Click "Generate contact card".
3. Review the generated QR code in the export panel. Expand "View vCard source" to inspect the raw contact text.
4. Click "Download .vcf file" to save the contact card, or "Download QR code" to save a scannable image of it. Use "Download preview image" below the live preview to save the visual card as a PNG, even before generating the vCard.

## Notes

- QR codes generated with the [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) library (loaded from a CDN), so scanning them saves the full contact directly without needing the .vcf file.
- The birthday field uses the standard `BDAY` vCard property in `YYYYMMDD` format.
- If a profile picture makes the vCard too large to fit in a QR code, the QR code is generated without the photo while the downloaded `.vcf` file still includes it.
- Profile pictures are resized to a maximum dimension of 240 pixels and converted to JPEG for the contact file.
- Contact generation runs in the browser; it does not upload contacts to a contact database. The QR code and downloaded files contain your contact details, so share them intentionally.
- An internet connection is needed to load the CDN-hosted QR and [html2canvas](https://html2canvas.hertzen.com/) libraries. Repository page-view analytics are separate from contact generation.
- The PNG preview renderer loads only when you first download a preview, reducing the initial page load. A failed load can be retried.

## Files

| File | Purpose |
| --- | --- |
| [index.html](index.html), [styles.css](styles.css) | Contact form, result preview, and responsive layout |
| [app.js](app.js) | Contact formatting, photo resizing, QR generation, and downloads |
| [logo.svg](logo.svg), [favicon.svg](favicon.svg), [ui-preview.svg](ui-preview.svg), [ui-preview.png](ui-preview.png) | Branding and preview artwork |
