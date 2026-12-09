# Simply Deed Poll: website, orders and admin

One small Node server runs the website, takes orders and runs the admin. It needs **Node 22.13 or later**
and nothing else: there are no packages to install. Orders are kept in one SQLite file in `data/`.

```bash
cd deedpoll
npm run set-password   # choose the admin password (12+ characters)
npm start              # http://localhost:3000, admin at http://localhost:3000/admin
npm run seed           # optional: fill an empty database with sample orders to try the admin
```

## The admin (`/admin`)
- **Today**: every paid order by stage (to print, to post), next-day orders flagged first, the last 30 days
  of orders, takings and abandoned carts, and the latest abandoned carts.
- **Orders**: search by name, order number, email or postcode, with a tab for each stage.
- **An order**: move it to the next stage, edit names or address, add a Royal Mail tracking number and notes,
  see its history, and open the deed poll.
- **Deed poll**: the full legal wording on an A4 page, ready to print (or with a PROOF mark, for checking). There is wording for adults and for a parent on behalf of a child under 16.
- **Abandoned carts**: people who gave their email on the order form but didn't pay, with a ready-written
  email and a "mark emailed" button. They are deleted automatically after 30 days.
- **New deed poll**: make an order taken by phone or email, with a live preview of the deed.

Opened without the server (for example from the file, or as a preview), the admin runs as a demo on
sample orders and says so; nothing is saved.

## Settings (environment variables)
| Name | What it does |
| --- | --- |
| `PORT` | Port to listen on (default 3000) |
| `SITE_URL` | Your public address, e.g. `https://simplydeedpoll.co.uk` (used in Stripe's return links) |
| `COOKIE_SECURE=1` | Only send the admin sign-in cookie over HTTPS. **Set this in production.** |
| `STRIPE_SECRET_KEY` | Turns on card payments through Stripe Checkout. Without it, orders are saved as "Not paid". |
| `STRIPE_WEBHOOK_SECRET` | Lets Stripe confirm payments. In Stripe, add a webhook to `https://your-site/api/stripe/webhook` for the event `checkout.session.completed`. |
| `TRUST_PROXY=1` | Behind a proxy or load balancer, read the visitor's address from `X-Forwarded-For` |
| `DATA_DIR` | Where the database lives (default `./data`). Put it on a disk that is backed up. |

## Security
- The admin password is stored only as a scrypt hash. Sign-in lasts 12 hours; changing the password signs
  out every device. Eight wrong passwords from one address lock it out for 15 minutes.
- The sign-in cookie is HttpOnly and SameSite=Strict, and every change needs a header only the admin
  script sends.
- The server recalculates every price itself and checks every name and postcode, including turning away
  Scottish postcodes. Only the website's own files are served: never the server code, the database or these notes.
- Back up `data/simply-deed-poll.db` regularly. It holds customers' names and addresses.

## Hosting on Render
`render.yaml` at the top of the repository sets everything up: a web service in Frankfurt on the Starter
plan, a 1 GB disk for the database (with Render's daily snapshots as backups), and the settings above.

1. In Render, choose **New > Blueprint**, connect GitHub and pick this repository and branch.
2. Fill in what it asks for: `SITE_URL` (your onrender.com address for now, your own domain later). Leave
   the Stripe keys blank until Stripe is set up.
3. When the first deploy finishes, open the service's **Shell** tab and run `npm run set-password`.
4. Add your domain under **Settings > Custom Domains** and add the DNS records Render shows at your
   domain registrar. Then change `SITE_URL` to `https://simplydeedpoll.co.uk`.

Keep it to one instance: the database is a single file on one disk.

## Files
- `index.html`, `styles.css`, `app.js`: the website and order form (it saves unfinished orders and sends
  completed ones to `/api/checkout`)
- `guarantee.html`, `refunds.html`, `terms.html`, `privacy.html`: policy pages
- `admin/`: the admin (`admin.js`, `admin.css`, `deed.js` for the deed wording, `demo.js` and `sample-data.js` for demo mode, `charts.js`)
- `server/`: `server.js` (the server), `db.js`, `auth.js`, `rules.js` (prices and checks), `seed.js`, `set-password.js`
- `brand/`, `fonts/`: logo and the Chivo typeface (SIL Open Font License)
- `COPY.md`: all site copy in one place

## Before launch
1. **Payment.** Add your Stripe keys (above). Emails to customers (order confirmation, proof, e-book) aren't
   sent automatically yet: Stripe can send receipts, and the admin opens a ready-written email for abandoned
   carts in your email app.
2. **Contact details.** The email address in the footer is a placeholder. There is no phone number on the site.
3. **Service promises to confirm:** prices (£15 / £39 / £59, postage £2.99 2nd class or £10 next day, Premium includes next day), same-day dispatch
   before 3pm, 120gsm paper, 40+ letters, reprint terms, the support hours, and "accepted where it was sent".
4. **Policy pages** are drafts: confirm every promise, fill in the [bracketed] company details, and have
   them checked by a solicitor, along with the deed poll wording in `admin/deed.js`.
5. **Photography.** The page has no photographs yet.
