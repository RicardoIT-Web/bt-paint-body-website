# Gallery admin (Área do Bruno) and quote emails

A small Node app where the shop owner signs in with a username and password and adds or removes gallery photos, with no GitHub account.

How it works: photos are resized in the browser, then the app commits them to `galeria/fotos/` in this repo using a GitHub token. That push runs the **Atualizar galeria** Action, which builds the web images and `galeria/galeria.json`, and Render redeploys the site. New photos show on the site a few minutes later.

## Hosting (Render)

Web service, free plan, Node runtime:

| Setting | Value |
| --- | --- |
| Root directory | `admin` |
| Build command | `npm install` |
| Start command | `npm start` |
| Health check path | `/healthz` |

On the free plan the service sleeps after 15 minutes without use, so the first visit after that takes about a minute to load.

### Environment variables

| Name | What it is |
| --- | --- |
| `ADMIN_USER` | Login name (default `bruno`) |
| `ADMIN_PASSWORD` | Login password. Set it in Render only. |
| `SESSION_SECRET` | Long random string used to sign the login cookie. Changing it logs everyone out. |
| `GITHUB_TOKEN` | Fine-grained GitHub token for this repo only, with **Contents: Read and write**. Set it in Render only. |
| `GITHUB_REPO` | Default `RicardoIT-Web/bt-paint-body-website` |
| `GITHUB_BRANCH` | Default `main` |
| `SITE_URL` | Live site, used to show thumbnails. Default `https://bt-paint-body-website.onrender.com` |
| `RESEND_API_KEY` | Resend API key for quote emails. Set it in Render only. |
| `QUOTE_TO` | Address that receives quote requests (comma-separate several). |
| `QUOTE_FROM` | Sender. Default `Site BT Pintura <onboarding@resend.dev>`; change it only after verifying a domain in Resend. |
| `SITE_ORIGINS` | Sites allowed to post the quote form, comma-separated. Default `SITE_URL`. Add a custom domain here when there is one. |

## Quote requests (`POST /api/pedido`)

The "Pedir orçamento" form on the site posts here. The app emails the request to `QUOTE_TO` with the photos attached, through Resend's HTTPS API (Render's free plan blocks SMTP). Nothing is saved on the server.

Turning it on:

1. Sign up at resend.com **with the address that should receive the requests**. Without a verified domain, Resend only sends to the account's own address. Free plan: 3,000 emails a month, 100 a day.
2. In Resend, create an API key with "Sending access".
3. In Render, open `bt-galeria-admin` > Environment and add `RESEND_API_KEY` (the key) and `QUOTE_TO` (the address). Save; the app restarts.
4. Send a test request from the site.

Protection: only the site's own address may post; a hidden field catches simple bots; 5 requests an hour per address and 80 a day in total; at most 8 photos of 3 MB each (they arrive at about 0.3 to 0.8 MB after the browser shrinks them). The site wakes the app when the visitor reaches the form, so a sleeping free instance has time to start.

## Security notes

- Sessions are signed, HttpOnly, Secure, SameSite=Strict cookies that last 12 hours.
- After 5 wrong passwords from one address, that address is blocked for 15 minutes. After 30 wrong passwords in an hour from anywhere, all logins pause for 30 minutes. The counters reset when the service restarts, so use a long random `ADMIN_PASSWORD` (16+ characters).
- Requests before login are limited to 10 KB; only signed-in photo uploads may be large.
- Errors return a short message, never internal details.
- The token can only touch this one repository. If it leaks, revoke it on GitHub and make a new one.

## Running locally

```bash
cd admin
npm install
ADMIN_PASSWORD=test SESSION_SECRET=dev GITHUB_TOKEN=<token> npm start
# open http://localhost:10000
```
