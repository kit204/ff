# Simply Deed Poll: website

A static site (plain HTML, CSS and JS, with no build step). Open `index.html` in a browser, or serve the folder:

```bash
npx serve deedpoll    # or: python3 -m http.server -d deedpoll
```

## Files
- `index.html`: the page (hero, where it's accepted, how it works, prices, order form, reasons, FAQ, footer)
- `styles.css`: all styles; colour and type tokens are at the top
- `app.js`: the order flow (3 steps), live deed preview, totals and upsells, entrance motion
- `guarantee.html`, `refunds.html`, `terms.html`, `privacy.html`: policy pages
- `brand/`: the logo (full, white, mark, favicon)
- `COPY.md`: all site copy in one place
- `fonts/`: Chivo, self-hosted (SIL Open Font License)

## Before launch
1. **Payment.** Set `window.DPB_CHECKOUT_URL` (in a small script before `app.js`) to a server endpoint that
   takes the order JSON, creates a Stripe Checkout session and answers `{ "url": "…" }`. Until then the form
   shows an order summary and takes no money. The total is sent as `totalPence`; **recalculate it on the
   server** from `plan` and `delivery`, and don't trust the browser's figure.
2. **Contact details.** The email address in the footer is a placeholder. There is no phone number on the site.
3. **Service promises to confirm:** prices (£15 / £39 / £59, postage £2.99 2nd class or £10 next day, Premium includes next day), same-day dispatch
   before 3pm, 120gsm paper, 40+ letters, reprint terms, the support hours, and "accepted where it was sent".
4. **Policy pages** (`guarantee.html`, `refunds.html`, `terms.html`, `privacy.html`) are drafts: confirm every promise, fill in the
   [bracketed] company details on the privacy page, and have them checked by a solicitor.
5. **Photography.** The page has no photographs yet. Good candidates are a real deed poll on a desk being
   signed, the printed pack and envelope, and the team at work.
