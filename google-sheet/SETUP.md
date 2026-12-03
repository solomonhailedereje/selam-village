# Bookings → Google Sheet + email, visitor counts and the admin page (one-time setup, about 10 minutes)

Every catering / event / room booking from the website will be saved as a row in a
Google Sheet, and you will get an email for each one. The same sheet also counts website
visits and stores the menu, and powers the admin page (`admin.html`).

## 1. Create the sheet
1. Go to https://sheets.google.com with the Google account that should receive the bookings.
2. Create a **blank spreadsheet** and name it **Selam Village bookings**.

## 2. Add the script
1. In the sheet, open **Extensions → Apps Script**.
2. Delete everything in the editor and paste the whole content of `google-sheet/Code.gs`.
   Then add two more script files with **+ (Add a file) → Script**, and paste one into each:
   - name **Telebirr**: the content of `google-sheet/Telebirr.gs` (online payments)
   - name **QRCode**: the content of `google-sheet/QRCode.gs` (draws the QR codes emailed to guests)
3. (Optional) To send the emails to a different address, put it inside the quotes on the
   `NOTIFY_EMAIL` line. Leave it empty to use the sheet owner's Gmail.
4. Click the **Save** icon.
5. Click the **gear icon (Project Settings)** on the left:
   - Set **Time zone** to `(GMT+03:00) Addis Ababa`, so visits and orders are counted per Addis Ababa day.
   - Under **Script properties** click **Add script property**: name `ADMIN_PASSWORD`, value = the **owner's**
     password for the admin page (user name `owner`). Choose a long one. **Don't put it in `Code.gs`**, because that file is public on GitHub.
     To change the password later, edit it here. No new deployment is needed.
     Other staff get their own accounts on the admin page (**Staff**), see below.

## 3. Publish it as a web app
1. Click **Deploy → New deployment**.
2. Click the gear icon next to "Select type" → **Web app**.
3. Set **Execute as: Me** and **Who has access: Anyone**.
4. Click **Deploy**, then **Authorize access**, choose your Google account.
   Google shows "Google hasn't verified this app" → **Advanced → Go to … (unsafe)** → **Allow**.
   (This is normal for your own script. It only lets the script add rows to your sheet, send emails,
   keep the menu photos you upload in a folder of your Google Drive, and keep guests' ID documents in a private Drive folder.)
5. Copy the **Web app URL** (it starts with `https://script.google.com/macros/s/…/exec`).

## 4. Connect the website
Paste that URL between the quotes on this line in `config.js`:

```js
window.SELAM_SHEET_URL = "";
```

(or send it to whoever maintains the site). Push the change to GitHub.

## Confirmation email to the customer
Every customer automatically gets a "we received your request" email, in the language they used
on the website (English or Amharic), listing what they filled in and saying you will call to confirm.
- It is sent from the Gmail account that owns the sheet, with the name "Selam Village".
  If the customer presses Reply, it goes to `NOTIFY_EMAIL` (or the sheet owner).
- To turn it off, set `SEND_CONFIRMATION = false` in the script.
- A free Gmail account can send about 100 emails a day this way, which is plenty.

## Checking bookings
- **Email:** one email per booking, subject "New event / catering booking: …" or
  "New room booking: …". Press **Reply** to answer the customer directly (if they gave an email).
- **Sheet:** tabs are created automatically: **Event & catering bookings**, **Meat supply requests** and **Room bookings**.
  Each row starts with **Received** (date/time) and **Status** = `New`; change the status to
  `Called`, `Confirmed`, `Cancelled` etc. as you follow up.
- Install the **Google Sheets** app on your phone to check bookings anywhere.

## Admin page
Open `admin.html` on the website (for example `https://<your-site>/admin.html`). The owner signs in with user name
`owner` and `ADMIN_PASSWORD`. The page isn't linked from the website and search engines are told not to list it.
Without signing in it shows nothing.

### Staff accounts
The owner opens **Staff → + Add a staff member** and enters a name, a user name and a password (at least 8 characters) for each person:
- **Rooms coordinator**: only **Rooms**. They see which rooms are free and when (the 14-day strip), all reservations,
  make walk-in and phone bookings, and check guests in and out by searching their name or scanning their QR code.
- **Kitchen coordinator**: only **Kitchen**. They receive the online food orders as they come in, move them along (cooking → ready → done), and keep track of what food is left: **Finished today** marks a dish as run out, so it cannot be ordered until they untick it.
- **Butcher**: only the **meat supply requests**. They see everything the customer filled in on the meat supply form (business, animals and kg, cuts, how often, delivery address, message), call the customer and set the status. They do not see rooms, food orders, events or the Google Sheet. New requests appear by themselves.
- **Reception**: Rooms, Kitchen and Orders (event, catering and meat requests).
- **Owner**: everything (Overview, Menu & photos, Staff too).

Everyone uses the same sign-in page; the role the owner gives decides what they see.
**Only the owner can cancel** a room booking after it has been confirmed (or the guest is in), or a food order once
the kitchen has accepted it. That is for correcting mistakes. Others see a note instead of the Cancel button. The kitchen can still
**Reject** a brand-new food order it cannot make, and must give a reason.

### Amharic and translation
The **EN / አማ** switch at the top of the admin page (and on the sign-in page) shows the whole admin page in Amharic or
English. Each device remembers its choice. Names, notes and addresses that customers typed are not changed. Instead,
orders and reservations with free text have a **Translate** button. It translates what the customer wrote into the language of the
page (Amharic → English or English → Amharic) using Google Translate, which is built into Apps Script and needs no setup.
Press it again to see the original. The Amharic wording of the admin page is in `admin-am.js`. Change it there if
something reads wrong.

Untick **Account is active** to block someone at once, for example when they leave. Their session ends straight away.
Passwords are stored only as salted hashes in the script properties, not in the sheet.
After 8 wrong passwords, that user name is locked for 15 minutes.
Each reservation's **History** records who created, confirmed, checked in or changed it.

### Online food orders and the kitchen screen
1. **Menu & photos** (owner): for each dish that can be ordered, enter a **Price (ETB)** and tick **Can be ordered online**, then **Save & publish**.
2. **Settings → Online food orders → Turn on** (owner). Under **Ordering settings**, choose what customers can pick:
   **Pickup**, **Delivery** (fee, the area you deliver to) and/or **Order from their table**. Also set the smallest order,
   the usual preparation time (shown to customers), and whether they may pay when they get the food. With telebirr set up
   (see below) they can also pay online, and then the order only reaches the kitchen once it is paid.
3. On `menu.html` customers see the prices and **Add** buttons, then **View order** at the bottom. They enter their name and phone
   (plus address for delivery or table number). They then follow their order live on `order.html`: received → cooking → ready / on its way.
4. The **Kitchen** screen has three columns (**New orders**, **Cooking**, **Ready / on the way**). It refreshes every 20 seconds and
   rings when a new order arrives. Leave the page open on a tablet in the kitchen, and tap anywhere once after signing in so the browser allows the sound.
   Buttons: **Start cooking** → **Ready** → **Handed over** (or **Sent out** → **Delivered** for delivery).
   **Sold out today** lets the kitchen stop orders for a dish that ran out.
5. **Orders from the table:** print a QR code on each table that opens `https://<your-site>/menu.html?table=5`
   (with that table's number). The order form then fills in the table number by itself.
6. Prices are always taken from the Menu sheet, so a customer cannot change them. Food orders are saved in the
   **Food orders** tab of the sheet, and the owner's **Overview** shows food sales, most ordered dishes and the time to get orders ready.

### Rooms, prices and maintenance (owner)
Admin page → **Rooms → Room settings**:
- **Prices** in ETB for the two packages. All rooms are the same, so there is one price for each: the **Day package** (a room for the day only, no night, e.g. 08:00–18:00) and the **Night package** (per night).
  A price left at 0 means "price confirmed by phone", and online payment is not offered for it.
- **Rooms:** the 10 rooms with their number. Untick **In service** to take a room out for
  maintenance. With dates it is out only for that period, without dates until you tick it again. Rooms out of service
  are not offered on the website.
- Day package hours, night package check-in and check-out times (shown to guests), and how long a room is held while a guest pays.
- **Free rooms, next 14 days** at the top of the Rooms page shows how many rooms are still free each day.
- **Overview → Rooms** (owner): occupancy per day, room nights sold, day packages, bookings value, amount paid (and paid by telebirr),
  day vs night package, payment method, website vs reception, cancellations.

### Rooms: reservations, ID documents and QR codes
- **Website bookings** (`rooms.html`): guests choose the **Day package** or the **Night package** and their dates. They see straight away
  how many rooms are free and the total price. They must fill in name, phone, email, nationality, home address,
  ID type and ID number, and attach a photo or PDF of their ID. Then:
  - **Pay now with telebirr:** the room is held while they pay. When telebirr confirms the payment the booking is **Confirmed**
    automatically and the guest gets their QR code by email and on screen. You get a "PAID room booking" email. If they don't pay in time, the booking is cancelled and the room is free again.
  - **Pay at the hotel:** the booking arrives as **Pending**. The guest gets a "we received your request" email, and you get an email.
- **Confirm** a pending booking on the admin page (Rooms → open it → room number → **Confirm & email QR code**).
  The guest gets an email in their language with their QR code (also attached as an image). The QR code holds only the booking code (like `SV-K7P3QX`), no personal data.
- **Walk-ins / phone bookings:** **+ New reservation**. All fields with * and the ID document are required. On a phone
  you can photograph the ID with the camera. Choose the Day package or the Night package. The price fills in from Room settings and you can change it (discounts).
  Record the payment method and the amount paid. The room-number box suggests the rooms still free for those dates.
  If no room is free, you are warned before saving. Reservations made by staff are confirmed straight away, and the QR code
  is emailed if you enter an email; otherwise **Print** it or show it on screen.
- **At reception:** **Scan QR code** opens the camera (allow camera access the first time). Or type the code, or search by
  name, phone, booking code, ID number or room number. Then **Check in** and later **Check out**.
  The lists **Arriving today**, **Staying now** and **Leaving today** show who to expect.
- **ID documents** are saved in the Drive folder **Selam Village guest ID documents (private)**. It is not shared with anyone;
  staff see a document only through the admin page after signing in. Don't share that folder. It contains personal data,
  so delete old documents when you no longer need them, and follow Ethiopia's data protection rules (Personal Data Protection Proclamation No. 1321/2024).
- Reservations are in the sheet tab **Room reservations**. Edit them on the admin page rather than in the sheet.
- **Overview:** page views, visitors, new visitors, visits per day, most viewed pages, where visitors come from
  (Google, Instagram, TikTok…), language and phone vs computer, plus orders per day and by type. Choose 7 days, 30 days, 90 days or 1 year.
- **Orders:** every booking and meat supply request, newest first, with tap-to-call phone numbers. Change the
  status (New → Called → Confirmed → Done, or Cancelled) right there; it is saved in the sheet.
  "Waiting for a call" counts orders still marked New.
- **Menu & photos:** the first time, press **Copy the current menu**, check it and press **Save & publish**.
  After that you can edit names and descriptions (English and Amharic), labels (Signature, Spicy…), hide a dish,
  change the order, add or delete dishes, and upload a new photo for any dish or category from your phone or computer.
  Photos are shrunk automatically and kept in the Drive folder **Selam Village website photos**. Don't delete
  that folder or the photos in it, because the website shows them from there. Changes appear on the menu page right after saving.
- "Don't count my own visits from this device" (ticked by default when you sign in) keeps your own visits out of the numbers.

Visitor counting stores no names, IP addresses or cookies. Each browser gets a random id so a person
who opens five pages counts as one visitor. Data is in the **Visits** tab. The **Menu** tab holds the menu.
You can edit it directly in the sheet too; untick **Show** to hide a dish.

## Switching online payment and online food orders on and off
Both start **off**. The owner switches them in the admin page under **Settings**, with one click each:
- **Online payment with telebirr → Turn on / Turn off.** While it is off, guests book rooms as a request and pay at the
  hotel, and food is paid when it is collected or delivered. It can only be turned on once the telebirr details below are
  saved, and turning it on first checks the connection with telebirr.
- **Online food orders → Turn on / Turn off.** While it is off, the menu page only shows the dishes. **Ordering settings**
  next to it sets pickup, delivery, table orders, delivery fee and so on.

- **Room prices / Menu prices on the website: Hide / Show.** Hiding removes the prices from the website (and from guest
  emails) without deleting them: press Show and they come back as they were. While room prices are hidden, guests still see
  free rooms and book, the price is confirmed by phone and paid at the hotel. While menu prices are hidden, online food ordering pauses.

- **Ordering hours and fasting days** (Kitchen → Ordering settings, owner): online orders are taken until the
  **Last order at** time (9 pm to start with; an optional **First order at** time too). On the ticked **fasting days**
  (Wednesday and Friday to start with) and on any **special occasion** dates you add, only vegan dishes can be ordered online:
  the dishes in the Vegan category or with the vegan tag in Menu & photos. Times follow the Apps Script's time zone
  (Project settings → Time zone: Addis Ababa).
- **Finished today** (Kitchen, for the kitchen coordinator and the owner): tick a dish when it runs out; the menu shows
  it as finished for today and it cannot be ordered. Untick it when there is more.

## telebirr online payment
Online payment needs a **telebirr merchant account** from Ethio Telecom (ask for the "H5 C2B Web Checkout"
integration). They give you a **Fabric App ID**, an **App Secret**, a **Merchant App ID** and a **merchant short code**. You
register an RSA **public key** with them and keep the matching **private key** (the person who sets up the account can make the pair).

Then, in the admin page, open **Settings → telebirr connection**:
1. Choose **Test** (Ethio Telecom's test system), enter the four details and paste the private key, and press **Save**.
   The App Secret and private key are stored only in the Apps Script's properties. They are never shown again and never reach the website.
2. Give Ethio Telecom the **Notify URL** shown there.
3. Press **Test the connection**. telebirr must answer, or you see its error message.
4. **Turn on** online payment and make one small test payment with the test system.
5. Switch **Environment** to **Live**, save, and turn it on again. You are asked to confirm, because customers then pay real money.

How a payment works: the guest is sent to **telebirr's own payment page**. The booking or food order stays
"Awaiting payment" (the room is held) until telebirr says it is paid. Only then is the room confirmed and the QR code sent,
or the food order passed to the kitchen. The site always asks telebirr directly (it never trusts the message telebirr sends
back) and checks the amount paid against the price. If the guest doesn't pay in time, the booking is cancelled and the room
is free again. If telebirr can't be reached when the guest presses Pay, the room booking is kept as a normal request
(pay at the hotel) and the guest is told.

The telebirr part (`Telebirr.gs`) follows telebirr's H5 C2B quick guide as implemented by the open-source telebirr-js
client. Ethio Telecom's documentation for your account wins if anything differs. That is why it is worth testing with the test system first.
If telebirr refuses calls from Google's servers (some setups allow only fixed IP addresses), the payment part needs a small
server with a fixed address. Ask the person who maintains the site.

## If you edit the script later
Use **Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy** so the
same URL keeps working.

**Updating from an older version of the script:** paste the new `Code.gs`, add `ADMIN_PASSWORD` (step 2.5),
then deploy a new version as above. Google asks you to authorize again, because the script now uses Google Drive
for menu photos and ID documents, connects to telebirr, and translates customer notes.
