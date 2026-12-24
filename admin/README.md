# Gallery admin (Área do Bruno)

A small Node app where the shop owner signs in with a username and password and adds or removes gallery photos, with no GitHub account.

How it works: photos are resized in the browser, then the app commits them to `galeria/fotos/` in this repo using a GitHub token. That push runs the **Atualizar galeria** Action, which builds the web images and `galeria/galeria.json`, and Render redeploys the site. New photos show on the site a few minutes later.

## Customer reviews

The home page has a "Deixar a minha avaliação" form. It posts to `POST /api/avaliacao` here (allowed only from `SITE_URL`, or the origins in `SITE_ORIGINS`), and the review is committed to `avaliacoes/pendentes.json`, which is never published. Bruno sees it at the top of the admin page and chooses **Aprovar e publicar** (moves it to `avaliacoes/aprovadas.json`, which the site build publishes and the home page shows) or **Apagar**. Published reviews can be taken down again with **Retirar do site**.

Limits: 3 reviews per hour per address, 30 a day in total, and at most 50 waiting for approval. Links are refused and a hidden honeypot field catches simple bots. Only the name, the text, yes/no recommendation and the date are stored; no email or IP address. The "100% recomendam · 9 avaliações no Facebook" line on the site is about Facebook only and is not changed by these reviews.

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
| `SITE_URL` | Live site, used to show thumbnails and to allow the review form. Default `https://bt-paint-body-website.onrender.com` |
| `SITE_ORIGINS` | Optional, comma-separated site addresses allowed to send reviews (e.g. after adding a custom domain). Default: `SITE_URL` |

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
