# Selam Village — ሰላም ቪሌጅ

Website for **Selam Village**, a traditional Ethiopian restaurant and catering company established in 1980 E.C. (1988 G.C.) as Selam Butchery & Grocery.

- Bilingual: English / Amharic (toggle in the header, choice is remembered). In Amharic, years use the Ethiopian calendar and booking forms show an Ethiopian-calendar date picker (dates are converted to Gregorian in the email)
- Location: Giorgis, next to Wube Berha Apartment, Addis Ababa
- Separate short pages: `index.html` (home), `story.html`, `menu.html`, `halls.html` (traditional hall, modern hall & in-house events), `rooms.html` (guest rooms + booking request form), `catering.html` (two packages, at Selam Village or at your place, that open a pre-filled booking form), `meat-supply.html` (meat supply for hotels, restaurants and supermarkets, with its own request form). Address, phone, email, opening hours and directions are in the footer of every page; the map is at the end of the home page.
- Ox-skull logo (`images/logo-mark.svg`; the round "SINCE 1988 · ከ፲፱፻፹ ዓ.ም. ጀምሮ" emblem is inline SVG in each page)
- Photos: the restaurant's own photos, plus some Wikimedia Commons stock photos still to be replaced (see `images/README.md`)
- Pure HTML/CSS/JS — no build step. Open `index.html` or host on GitHub Pages.
- Admin page at `admin.html`: visitors, orders, room reservations with QR codes, staff accounts and menu/photo editing (see `google-sheet/SETUP.md`). Room bookings from the website show live free rooms and prices (day package or night package), require the guest's details and an ID document, and can be paid with telebirr for instant confirmation. Once the menu is saved from the admin page, the website shows the sheet's menu; the dishes written in `menu.html` are only the fallback.

## Before going live — replace placeholders
- A real modern hall photo at `images/modern-hall.jpg` and a room photo at `images/rooms.jpg` (see `images/README.md`)
- The year Selam Butchery & Grocery 2 opened (story timeline shows "Expansion"), room amenities and the vegetarian dishes on the menu — confirm they match what Selam Village really offers
- Booking forms, visitor counts, the admin page and the editable menu → Google Sheet: follow `google-sheet/SETUP.md`, then paste the web-app URL into `config.js`
- The email link in the footer of each page
- Map pin: SELAM VILLAGE, plus code 2QR3+98W, Addis Ababa (9.040987, 38.753328); directions open https://maps.app.goo.gl/ej9dbjs5g9aEZ6Nj7

## Files
- `*.html` — one file per page (English text; header/footer are repeated in each page, so edit nav links in all of them)
- `i18n.js` — Amharic translations keyed by `data-i18n`
- `styles.css` — design
- `config.js`: the Google Apps Script web-app URL (one line)
- `script.js`: language toggle, nav, menu tabs, Ethiopian date picker, booking forms (sent to Google Sheet), visitor counter, menu loaded from the sheet
- `admin.html`, `admin.js`, `admin.css`: staff admin page (`/admin.html`) with personal staff accounts (Owner / Reception / Rooms coordinator / Kitchen coordinator / Butcher / Waiter / Barista / Cashier / Butcher cashier), English or Amharic interface (`admin-i18n.js`, wording in `admin-am.js`), a Translate button for what customers wrote, a kitchen screen for online food orders, visitor statistics, orders with status, room reservations (guest details, required ID document, QR codes, scan to find, check in/out), and the menu & photo editor
- `admin-floor.js`: the restaurant floor on the admin page: waiters take orders at the tables (meat by the kilo in 0.5 kg steps), the kitchen, bar and butcher counter see their own dishes, two cashiers (kitchen & bar / butcher) take payment, and the bar stock (deliveries, counts, automatic deduction on every sale). Backend: `google-sheet/Floor.gs`
- `order.js` (on `menu.html`): online food ordering (prices, basket, checkout: pickup, delivery or table); `order.html`, `order-status.js`: the customer's live order status
- `booking.html`, `booking.js`: a guest's booking page (after telebirr payment): status, QR code to show at reception
- `vendor/`: QR code generator (MIT) and QR reader (Apache-2.0) used by the admin and booking pages
- `google-sheet/Telebirr.gs`: telebirr online payment (H5 C2B Web Checkout, RSA-PSS request signing); `google-sheet/QRCode.gs`: QR codes for emails
- `google-sheet/`: the Google Apps Script that saves bookings to a sheet, emails you, counts visits and serves the admin page, with setup steps
