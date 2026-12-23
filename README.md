# BT Paint & Body Work website

Website for **Bruno Tiopisto – Pintura e Bate-Chapas**, a car paint and body work shop in Portugal.

The site will be a fully responsive static website (phone, tablet and desktop) that shows the shop's services and lets customers send photos of damage to their car so the owner can give a price and book the job in.

## Planned features

- **Responsive static site**: plain HTML, CSS and a little JavaScript, no build step needed to run it.
- **Pages / sections**: home, services (paint, body repair, dent and scratch repair, bumpers, polishing), recent work gallery, about, contact and location.
- **Damage photo upload**: customers fill in a short form (name, phone, email, car make/model, description of the damage) and attach photos of the damage. The submission goes straight to the owner so they can price the repair and arrange a booking.
- **Booking requests**: customers pick a preferred date/time with the quote request; the owner confirms by phone or email.
- **Contact shortcuts**: tap-to-call, WhatsApp and map links for mobile users.
- **Portuguese first**, with English as an option.

The photo upload is the only part that needs something outside a static site. The quote form posts to the small admin app on Render (`admin/pedidos.js`), which emails the request to the owner with the photos attached, using Resend's free email API. Photos are shrunk in the customer's browser first, so up to 8 fit in one email. Nothing is stored on the server. See `admin/README.md` for setup.

## Project structure

```
.
├── README.md
├── index.html               # home page (Portuguese)
├── galeria.html             # gallery of past works
├── css/style.css
├── js/main.js               # mobile menu, photo previews, form submit
├── js/gallery.js            # gallery grid and lightbox
├── galeria/
│   ├── fotos/               # owner uploads photos here
│   ├── web/ , mini/         # generated web images and thumbnails
│   └── galeria.json         # generated list the site reads
├── scripts/build-gallery.mjs# builds the gallery (run by the GitHub Action)
├── admin/                   # owner login to add/remove gallery photos (Render web service)
└── assets/
    └── logo/
        ├── logo.png                 # main badge, transparent background (full size)
        ├── logo-600.png / -1200.png # web sizes (used on the site)
        ├── icon-32 / -180 / -512.png# favicon and app icons
        └── source/                  # original supplied file + transparency script
```

The form `action` in `index.html` points at the admin app (`https://bt-galeria-admin.onrender.com/api/pedido`). If the site moves to a custom domain, add it to `SITE_ORIGINS` in the admin app's Render settings.

## Gallery of past works

The gallery page (`galeria.html`, "Galeria" in the menu) shows past jobs **by project**: a card per project (cover = its last photo, newest project first), and opening one (`galeria.html#<project>`) shows its photos. Each project is a folder in `galeria/fotos/` named after the project (e.g. `galeria/fotos/Suzuki Vitara/`); photos placed directly in `galeria/fotos/` show as "Outros trabalhos". Empty project folders are not shown.

The owner creates projects and adds and removes photos from the **admin page** (`admin/`, a small app on Render with a username and password, no GitHub account needed). See [admin/README.md](admin/README.md).

Photos can also be uploaded straight to `galeria/fotos/` on GitHub (**Add file → Upload files → Commit changes**), from a phone or a computer. A GitHub Action (`.github/workflows/galeria.yml`) then makes web-size images and thumbnails in `galeria/web/` and `galeria/mini/`, updates `galeria/galeria.json` and commits them, and Render redeploys the site. It takes a few minutes. Deleting a photo from `galeria/fotos/` removes it from the site the same way.

- The file name becomes the caption (`Peugeot 308 - para-choques.jpg` → "Peugeot 308 - para-choques"). Camera names such as `IMG_1234.jpg` get no caption.
- Photos are shown in the order they were uploaded (first uploaded first; within one upload, the order they were picked), 24 at a time with a "Ver mais" button.
- To rebuild locally: `npm install && npm run galeria`.

Instructions in Portuguese for the owner are in `galeria/fotos/LEIA-ME.md`.

## Pending actions

- [ ] **Turn on quote emails**: create a free Resend account with the address that should receive requests, then set `RESEND_API_KEY` and `QUOTE_TO` in the admin app on Render (steps in `admin/README.md`). Until then the form tells customers to phone instead.
- [ ] Services section was removed for now; bring it back if wanted.

## Running it locally

No install is needed. Clone the repo and either open `index.html` in a browser, or serve the folder so links and uploads behave like they will online:

```bash
git clone https://github.com/RicardoIT-Web/bt-paint-body-website.git
cd bt-paint-body-website
python3 -m http.server 8000
# then open http://localhost:8000
```

## Deploying

Any static host works (GitHub Pages, Netlify, Cloudflare Pages, Render static sites). Point the host at the repository root; there is no build command.

## Brand

The logo is the badge supplied by the owner (neon green, black and white). The site uses the same green for buttons and accents.
