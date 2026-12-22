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

The photo upload is the only part that needs something outside a static site, because files have to be stored and delivered to the owner. The plan is to use a hosted form service that accepts file uploads (for example Formspree, Netlify Forms or a small serverless function) so the site itself stays static and free/cheap to host.

## Project structure

```
.
├── README.md
├── index.html               # home page (Portuguese)
├── css/style.css
├── js/main.js               # mobile menu, photo previews, form submit
└── assets/
    └── logo/
        ├── logo.png                 # main badge, transparent background (full size)
        ├── logo-600.png / -1200.png # web sizes (used on the site)
        ├── icon-32 / -180 / -512.png# favicon and app icons
        └── source/                  # original supplied file + transparency script
```

Before going live, set the form `action` in `index.html` to a real endpoint (e.g. a Formspree form ID) so photo uploads reach the owner.

## Pending actions

- [ ] **Connect the quote form to Formspree** (or similar): create a form, then replace `YOUR_FORM_ID` in the form `action` in `index.html`. Until then the photo upload only works as a demo and nothing reaches the owner.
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
