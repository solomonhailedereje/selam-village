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
   Then add five more script files with **+ (Add a file) → Script**, and paste one into each:
   - name **Telebirr**: the content of `google-sheet/Telebirr.gs` (online payments)
   - name **QRCode**: the content of `google-sheet/QRCode.gs` (draws the QR codes emailed to guests)
   - name **Floor**: the content of `google-sheet/Floor.gs` (waiters, kitchen / bar / butcher screens, cashiers, bar stock)
   - name **Finance**: the content of `google-sheet/Finance.gs` (finance reports and salaries on the admin page)
   - name **Forecast**: the content of `google-sheet/Forecast.gs` (when to order next: learns from the sales and the suppliers' delivery times)
   - name **Promo**: the content of `google-sheet/Promo.gs` (promotional emails to customers, with an unsubscribe link)
3. (Optional) To send the emails to a different address, put it inside the quotes on the
   `NOTIFY_EMAIL` line. Leave it empty to use the sheet owner's Gmail.
4. Click the **Save** icon.
5. Click the **gear icon (Project Settings)** on the left:
   - Set **Time zone** to `(GMT+03:00) Addis Ababa`, so visits and orders are counted per Addis Ababa day.
   - Under **Script properties** click **Add script property**: name `ADMIN_PASSWORD`, value = the **admin's**
     password for the admin page (user name `admin`). Choose a long one. **Don't put it in `Code.gs`**, because that file is public on GitHub.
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
Open `admin.html` on the website (for example `https://<your-site>/admin.html`). The admin signs in with user name
`admin` and `ADMIN_PASSWORD` (the old user name `owner` still works with that password). The page isn't linked from the website and search engines are told not to list it.
Without signing in it shows nothing.

### Staff accounts
The admin (or the general manager, for the team roles) opens **Staff → + Add a staff member** and enters a name, a user name and a password (at least 8 characters) for each person:
- **Rooms coordinator**: only **Rooms**. They see which rooms are free and when (the 14-day strip), all reservations,
  make walk-in and phone bookings, and check guests in and out by searching their name or scanning their QR code.
- **Kitchen coordinator**: only **Kitchen**. They receive the online food orders as they come in, move them along (cooking → ready → done), and keep track of what food is left: **Finished today** marks a dish as run out, so it cannot be ordered until they untick it.
- **Butcher**: only the **meat supply requests**. They see everything the customer filled in on the meat supply form (business, animals and kg, cuts, how often, delivery address, message), call the customer and set the status. They do not see rooms, food orders, events or the Google Sheet. New requests appear by themselves.
- **Reception**: Rooms, Kitchen and Orders (event, catering and meat requests).
- **General manager**: looks at every team screen without changing it, sees **Departments** (KPIs and what to improve)
  and **Staff KPIs**, gives staff their team roles (**Staff**), plans holidays (**Holidays**) and sets up the restaurant
  rooms and tables (**Tables**). Never sees prices, totals or payments.
- **Owner**: sees how everything is going, money included: **Departments**, **Overview**, **Staff KPIs**, holidays and
  every screen, read-only. Changes nothing.
- **Admin**: everything, including Menu & photos, Staff and Settings. Staff saved as "Owner: everything" before this
  update became Admin automatically.

Everyone uses the same sign-in page; the role decides what they see.
**Only the admin can cancel** a room booking after it has been confirmed (or the guest is in), or a food order once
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

## Restaurant floor: waiters, stations, cashiers and bar stock
Staff accounts (admin page → **Staff**) can now also be a **Waiter**, **Barista**, **Cashier** (kitchen & bar bills) or
**Butcher cashier** (raw meat and tibs bills). To get started:
1. **Menu & photos**: give every dish a price and choose where it is **Made at**: Kitchen, Bar or Butcher. For raw meat and
   tibs choose Butcher, tick **Sold by the kilo** (the price is then per kg; waiters order in 0.5 kg steps) and choose the meat
   (ox, goat or sheep). Dishes hidden on the website can still be ordered by waiters, as long as they have a price.
2. **Store** (admin or inventory): add each item you buy (**New stock item**): what it is counted in, whether the **Bar**
   or the **Kitchen** uses it, when to warn for the shelf and for the store, and (admin only) the buying price.
   Then in **Menu & photos** link drinks to their item under **Takes from stock** (e.g. 1 bottle per serving).
3. **Inventory** (a new staff role) registers every delivery into the store (**Delivery received**) and counts the store.
4. The **bar** and the **kitchen** each have a **Stock** screen: what is on their shelf, what is **missing** or running low,
   and **Request from the store** (one press fills in everything that is missing). The inventory person hears a beep,
   presses **Supply** and enters what they hand over (the store goes down). The bar or kitchen presses **Received** and
   enters what really arrived (their shelf goes up). Any difference is written on the request and in the history.
   Sales take the shelf down by themselves; cancelled orders give it back. Every change is in the **Stock moves** sheet,
   and the requests are in the **Store requests** sheet.

The sheet gets new tabs: **Table orders** (one row per round a waiter sends), **Stock**, **Stock moves** and **Store requests**.

**Activate / deactivate staff.** On the **Staff** screen, each account has a **Deactivate** button (and **Activate** to
let them back in). A deactivated person is signed out at their next step and cannot sign in until activated again;
nothing they did is deleted. The admin can do this for every account; the general manager for the team roles (not for
admin, owner or manager accounts). Nobody can deactivate their own account.

**New employees register themselves.** On the sign-in page, **New employee? Register** asks for their name, a user name,
their email, phone (optional), the job they do and a password. They cannot sign in yet: the general manager (and the admin)
gets an email and sees them under **Staff → Waiting for approval**, chooses the role and presses **Approve** (the employee
gets an email that their account is ready) or **Refuse** (the registration is deleted). Staff can still be added directly
with **+ Add a staff member**.

**Roles of your own.** **Staff → + New role** makes a role with its own name (for example "Head waiter" or "Night guard")
that works like one of the built-in roles: it gets the same screens. It can then be given to staff and chosen by people who
register. Changing what it works like changes it for everybody who has it.

**Archive (left or fired).** Open a person with **Edit** and press **Move to the archive**, with a short reason. They are
signed out, can no longer sign in, and leave the staff list and every work screen; nothing they did is deleted. The
**Archive** at the bottom of Staff lists them, with **Bring back** if they return.

**Forgot password.** **Forgot your password?** on the sign-in page sends a link to the email address of the account
(user name or email can be typed). The link works once, for one hour, and opens a page to choose a new password. Staff
without an email address ask the general manager, who sets a new password under **Edit**. The link points to the address
in the script property **ADMIN_URL**; without it, to https://solomonhailedereje.github.io/selam-village/admin.html. If the
staff page lives somewhere else, add ADMIN_URL in Apps Script → Project settings → Script properties. Emails are sent
from the Google account that runs the Apps Script; set NOTIFY_EMAIL in Code.gs to choose who hears about new registrations.

**Rooms calendar.** The Rooms screen starts with today's numbers (arriving, leaving, staying, to confirm, free tonight).
**Calendar by room** shows one row per room and a coloured bar per booking: tap a bar to open the booking, or an empty square
to book that room on that day. **Month** shows how full each day is, with arrivals (↘) and departures (↗); tap a day to see
its guests. **List** is the old list with search and filters.

**Breakages.** The barista, the kitchen, the waiters and the butcher press **💥 Breakage** on their screen and report what
was broken, spilled or spoiled. A stock item comes off the shelf at once ("Broken" in Stock moves); something that is not in
the stock (a glass, a plate) is only written down. Reports are kept in the **Breakages** tab. The owner and the admin see
every report with its value and hear a sound when a new one comes; the general manager sees them without the value.

**Waiters per room.** Under **Tables**, the general manager taps the waiters' names next to each room. A waiter then sees
"Your rooms" and those rooms first when choosing a table (the others are folded away, for standing in for a colleague);
the room names on every floor map show who looks after them.

**Dishes (general manager).** Under **Dishes** the manager adds a dish or drink (name, category, made at the kitchen, bar
or butcher counter, price) with the raw materials one serving takes; a raw material that is not in the stock yet can be
made there. The dish is on the waiters' list within half a minute. Every sale takes its raw materials off the shelf, and
when a shelf reaches its "Low at" level, a request to the store is made by itself ("Requested by: Automatic"), unless one
is already open. The manager never sees prices: when changing a dish, an empty price keeps it.

**Online food orders on/off.** The admin has a switch at the top of the **Kitchen** screen: one tap turns website food
orders off, and on again whenever wanted.

**Offers (on the house).** In the basket, the waiter presses 🎁 next to a dish, chooses who offers it (the owner
accounts are listed; "Someone else…" lets them type a name) and writes the name of the guest it is offered to. That dish
costs nothing on the bill (stock is still taken off). Each offer starts as **Not approved yet**, also on the waiter's
screen (next to the dish and under **My offers**). The owner hears a sound and sees a message when a new offer comes, and
approves or refuses it under **Offers** whenever they get to it; the waiter's screen then shows **Approved** or
**Refused**. Offers are kept in the **Offers** tab of the sheet; the general manager sees them without the value.

**Waiters hear when food is ready.** When the kitchen, the bar or the butcher counter presses **Ready**, the waiter who
took the order gets a sound, a vibration and a message such as "Traditional hall 1 · 5: Kitchen · Ready – 1 × Doro wat",
and the dish shows in **Ready to serve** at the top of their screen until they press **Served**. If it is not picked up,
they are reminded every 3 minutes. The waiter's screen checks every 10 seconds. With **🔔 Turn on alerts** the phone also
shows a notification when the page is in the background. The page must stay open in the browser (on an iPhone, add the
page to the home screen first: Share → Add to Home Screen; iOS 16.4 or newer).

**Tables.** The restaurant starts with a default layout: Outdoor 1 and Outdoor 2 (8 tables each), Bar (6), Traditional
hall 1 and 2 (10 each), Sofa room (5) and Office (2). The general manager (or admin) changes the rooms and the number of
tables under **Tables**; **Back to the default** brings the standard layout back. Waiters pick the table on a map of the
rooms; tables are named by room and number (for example "Traditional hall 1 · 4", stored as `H1-4`). The cashiers see
the same map, coloured by what each table owes (red), telebirr waiting (yellow) and paid today (green).

**telebirr at the table.** When telebirr is switched on (Settings), the waiter presses **Pay with telebirr** on an open
table: the screen shows the total still unpaid (kitchen, bar and butcher) and a QR code the guest scans to pay. As soon as
telebirr confirms, the waiter's screen and the cashiers' screens show **Payment received** and the rounds are marked paid
(method telebirr). If the guest pays less than the bill, it shows **Check the telebirr payment** and the rounds stay
open for the cashier. Each payment is a row in the new **Table payments** tab.

**Holidays.** The general manager plans holidays, days off, sick days and training under **Holidays**; days where a team
role has nobody available are marked red, and the **Departments** page warns about them. They are kept in the
**Staff leave** tab.

## Guest reviews
The home page has a **Guest reviews** section: visitors give 1 to 5 stars, say what they visited and write a few words
(an email is optional and never shown). New reviews are **not** shown straight away: they wait in the admin page under
**Reviews** (admin, general manager and reception can publish; the owner can read) and you get an email for each one.
Press **Publish** to put a review on the website, or **Hide** for anything rude, false or spam. A reply you write is shown
under the review. Reviews are kept in the **Reviews** tab of the sheet. The website shows the average and the newest
reviews; after publishing it can take up to 5 minutes to appear.

## If you edit the script later
Use **Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy** so the
same URL keeps working.

**Updating to the version with waiters and bar stock:** paste the new `Code.gs`, add the **Floor** file (step 2.2),
then deploy a new version. (Later updates: paste both `Code.gs` and `Floor.gs` again.) Without the Floor file the admin page shows "floorAction_ is not defined".

**Updating from an older version of the script:** paste the new `Code.gs`, add `ADMIN_PASSWORD` (step 2.5),
then deploy a new version as above. Google asks you to authorize again, because the script now uses Google Drive
for menu photos and ID documents, connects to telebirr, and translates customer notes.

## Reports and simpler screens (December 2026)

- **Reports** (owner, general manager, admin) is the first screen: Today, Money, Restaurant & bar, Rooms, Stock, Team, Guests. Each page shows at most four numbers (compared with the period before), what needs attention, one chart and one short list. Choose Today, 7 days or 30 days. The general manager has no Money page and sees no amounts.
- The **owner** has only Reports and Offers. They can no longer open orders, tables, stock, rooms or holidays; those numbers are in Reports.
- The **general manager and admin** menu is grouped: Reports, Daily work, Stock, Team, Menu & guests, Setup. The detailed screens (Website & orders, Departments, Staff KPIs) are admin-only, under Reports.
- Bar, kitchen and butcher tickets show the **table number** big, with the room next to it.
- A breakage is reported from the **Breakages** tab only (the extra 💥 button on the work screens is gone).
- Long explanations on the work screens are folded under **ⓘ How this works**.
- Every screen has an icon. Staff with 2 to 5 screens (waiter, barista, kitchen, butcher, reception…) get plain tabs, at the **bottom of the phone** within reach of the thumb. Only the general manager and admin use the grouped menu.
- **＋ Add** (general manager and admin, top right): add a dish, staff member, holiday or role from any screen; the admin can also add a booking, a store delivery or a stock item. It opens the right screen and its form at once.
- Waiter on a phone: while there is something in the basket, a bar at the bottom shows the number of items and the total; one tap goes to **Send order**.
- Stock: every item has a small level bar with a mark at the warn level (red together with the word "low"). In Reports, percentages get a meter and ranked lists get a bar per row.
- **Team plan** (general manager and admin, menu → Team): 
  - *Tables per waiter*: choose a waiter, then tap **Whole room** or single tables; the summary shows each waiter's tables and how many tables have nobody. Press **Save**. Waiters see their own tables first (outlined in green) when they choose a table.
  - *Who does what*: everybody grouped by job; the menu next to a name changes the job at once. The general manager can give the team roles only; the admin can change anyone.
  - The rooms and the number of tables are still set under **Rooms & tables** (menu → Setup).

## Salaries, purchases, expenses, profit and VAT

- **Salaries**: every staff account has a *Monthly salary (ETB)* and *Started on* date (Staff → Add / Edit). The general manager must fill the salary when hiring someone or approving a registration. Fill it in for the people who already work there (the Staff list shows "not set").
- **Purchases**: when the inventory person registers a *Delivery received*, every line needs the price paid per unit (filled with the last price). Each line goes to a new **Purchases** sheet, and the item's buying price becomes the latest price.
- **Other expenses** (admin, menu → Reports → Expenses): rent, electricity & water, repairs, transport, marketing, taxes & fees, other. Saved in a new **Expenses** sheet.
- **Profit & pay** (owner and admin, Reports → 💹 Profit & pay), per month: income (restaurant & bar, rooms, online food), expenses (salaries for the month + goods bought + other expenses), profit, the salaries to pay person by person (part of the month for people who started or left during it), the goods bought, and the last 6 months.
- **VAT 15%**: menu prices are before VAT. The cashier's bill (tap a table on the map) shows subtotal, VAT 15% and the total to pay; telebirr at the table asks for the total with VAT. The VAT is written in the new *Main VAT* / *Butcher VAT* columns of the table orders; it is not counted as income. To change the rate, edit `VAT_RATE` at the top of Floor.gs.

## Tables on the map, joined tables, meat bought, bulk sales

- **Rooms & tables** (general manager): the map is the editor — tap **＋** in a room to add a table, **✕** on its last table to take one away (refused while that table has an open bill), "＋ Add a room", then Save. Names and codes are in the list below the map.
- **Joining tables** (waiters, cashiers, admin): for a big group, "⇄ Join a table" on a table's card or bill (or "⇄ Join two tables" in the table picker / on the cashier map). The tables become one table with the main table's number ("Outdoor 1 · 3 + 4"), one bill; orders sent to the joined table go to the main one. The join ends by itself when the bill is paid, or with "Separate the tables". Kept in the script property TABLE_JOINS.
- **General manager's menu**: "Make changes" (Team plan, Staff, Holidays, Rooms & tables, Dishes, Reviews) apart from "Information only" (all other pages, marked as such). Each thing is done in one place: no "＋ Add" shortcut menu for the manager, and a job is changed in Team plan → Who does what (the Staff form sets the job only when hiring).
- **Meat bought** (owner, admin): ox, goat or lamb, how many, the price of one; saved in the **Meat purchases** sheet and counted in the month's expenses.
- **Bulk sales** (butcher cashier, admin): meat supply customers — whole sheep, whole goat, whole ox or ox parts by the kg; the price of the day is written at each sale, VAT 15% is added, optional printed receipt. Saved in the **Bulk meat sales** sheet; counted as income (without the VAT). A cashier can cancel their own sale within 30 minutes. To change the products, edit `BULK_PRODUCTS` in Floor.gs.

## Phone orders paid later, split bills

- **Phone orders (butcher cashier → Bulk sales)**: choose "📞 Pays later (phone order)", with an optional *Ready on* and *Pays by* date. The order appears under **Waiting for payment** (with what each customer owes; overdue in red) for every butcher cashier, and as a number on the Bulk sales tab. When the money comes: choose the method → **Paid**. Customers seen before are suggested as you type (their phone is filled in). Counted as income on the day it is paid; the owner's Profit & pay shows what customers still owe.
- **Split bill (cashier, waiter)**: on a bill, "✂ Split the bill", then + / − on each dish for what this guest pays → Paid. The rest stays on the table ("Already paid" / "Still to pay"); repeat for the next guest. The waiter has the same "✂ Split the bill" on each table: it shows each guest's share and takes telebirr for just those items. Every payment is kept in the new *Pay log* column of the table orders (a round paid in several ways shows "Mixed" as the method); "Paid today" lists each payment.

## Room times in Ethiopian time (Amharic)

- The room hours set in the admin (day package hours, check-in, check-out) are written as a 24-hour clock (e.g. 14:00). On the Amharic website, the booking confirmation page and the Amharic confirmation email they are shown in Ethiopian time (14:00 → ከሰዓት በኋላ 8 ሰዓት, 08:00 → ጠዋት 2 ሰዓት, 18:00 → ማታ 12 ሰዓት). English keeps 14:00.
- The night package card says that the day of arrival is included, from the check-in time.

## Meat supply customers (Bulk sales)

- New sheet **Meat customers** (made automatically): name, phone, kind of business, address, TIN, notes. The "Bulk meat sales" sheet gets a **Customer ID** column.
- At each sale the butcher cashier chooses **Saved customer** (search by name, phone or business; what they still owe shows), **New customer** (saved to the list with the sale) or **One-time client** (not saved; no name needed when they pay at once, but a name is needed for a phone order paid later).
- Under the last 7 days, **Customers** lists everyone saved with what they owe, what they bought and their last order; **Sell** starts a sale for them, **Edit** changes their details or removes them from the list (their past sales stay).

## Kitchen: "Taken to the table"

- On the kitchen, bar and butcher screens the button on a ready dish is now **Taken to the table ✓**. Press it as soon as the dishes leave, also when another waiter carried them as a favour: the waiter's alerts, reminders and phone notification go away, and they get a quiet note "Already taken to the table, no need to go".

## Butcher counter orders (butcher cashier)

- New tab **Counter order**: a customer orders meat at the counter. **Pays now**: take away (no table) or brought to their table. **On the table**: it goes on that table's bill; the waiter already serving the table looks after it, or the cashier chooses the waiter when nobody serves it yet.
- The butcher counter prepares it as usual. On the waiter's screen the order shows in purple with "🔪 Ordered at the butcher counter by …", and the waiter hears an alert.
- The orders sheet gets a **Placed by** column.
- Fixed: with more than 600 rows in the orders sheet, updates (Ready, payments, history) could be written on the wrong row.

## Orders to suppliers (inventory)

- On **Store**, **＋ Order to a supplier**: supplier, phone, needed by, the items (or "＋ Add what is low in the store"). Each order gets a number (PO-2026-0001) and is kept in the new **Supplier orders** sheet.
- **📄 PDF** (one order) or **📄 PDF of these orders** (all open ones, or all): the company logo, name, address and phone, the order number and date, the supplier, and the inventory person's name, phone and email as the contact. In the print window choose **Save as PDF**.
- The phone and email on the PDF come from the inventory person's staff record (Staff → Edit): fill them in, otherwise the hotel's phone is used.

## Counter orders: waiter right away, table later

- A counter order paid with the bill always gets its waiter when it is taken (the waiter already serving the chosen table is suggested). The table can be left empty: the waiter sees "Butcher counter · no table yet" and presses **Put it on a table**. A waiter can also **Move to another table** any of their open orders.

## Bulk orders for a day (meat supply)

- In Bulk sales, **📅 Order for a day** with the delivery day (tomorrow by default). Paying is separate: paid now or later.
- The owner's **Meat bought** page shows at the top what customers ordered for each coming day, added up per product, to buy the animals in time.
- The butcher counter (and the butcher cashier) sees **Bulk orders to deliver**: on the day they write the total weight in kg and press **Dispatch** (earlier only after a question). New columns in "Bulk meat sales": Deliver, Dispatched at, Dispatched by, Weight kg.

## Store page for the inventory person

- Four tabs: **Goods in the store** (low items first, "Order what is low"), **Orders to suppliers** (make, PDF, **Receive**), **Kitchen & bar requests** (**Deliver**: taken out of the store automatically), **History**.
- **Receive** an order: each line shows what was ordered; keep ✓ when it is as ordered, otherwise write the quantity received and a note; write the price of one. It goes into the store and the purchases; the order shows "Everything as ordered" or "Not as ordered" with the differences. New columns in "Supplier orders": Received lines, Compliant, Invoice.

## Salaries (owner)

- New page **Salaries**: everyone with a salary this month (a month started part-way is paid for the days worked) and a big tick to press when paid; untick for a mistake. Kept in the new sheet **Salary payments**. The salary is written by the general manager in Staff when registering a person.
- The sign-in page no longer has "New employee? Register": the general manager registers new employees in Staff.

## Store pages, receiving, offers, bulk debts, buying plan

- The inventory person's store is now four pages in the menu: **Goods in the store**, **Orders to suppliers**, **Kitchen & bar requests**, **Store history**.
- **Receive** opens the order (number, supplier, date, its PDF) and asks for each item "Did it arrive as ordered? ✓ Yes / ✗ No" (No: how many arrived and what was wrong) and the price of one.
- "Offers" are now called **Offers to clients** (Amharic: ለደንበኞች ግብዣዎች).
- Butcher cashier: **Customer debts** is its own page. A bulk order not paid and not delivered yet can be changed (**✏️ Change the quantities**); the totals follow and the change is written in the note.
- Owner: **Bulk meat orders** (next to Reports) is the buying plan. Animals are bought on Wednesday, Friday and Sunday only; each order is planned on the last market day before its delivery, with sheep, goats and oxen added up (ox parts by the kilo ÷ the meat one ox gives, 150 kg by default, changeable on the page). Orders with no market day left before delivery are shown first, to buy as soon as possible.

## Company details on printed bills and receipts

Settings → **Company details on bills and receipts** (admin only): company name, name in Amharic, **TIN**, **VAT registration number**, address, phone, email, and a line for the bottom. Every printed bill (cashier, waiter), butcher-counter receipt and supplier order shows the logo and these details. A meat customer's TIN (saved on the customer) also prints on their receipt. Until the TIN and VAT number are filled in, Settings shows a warning. "Print a sample receipt" checks how it looks.

## Butcher cashier printouts

All printouts carry the logo and the company details (Settings → Company details): the counter-order receipt or order slip (prints by itself after saving; "Print" on each row), the customer **Statement** on Customer debts (everything the customer still owes), the **Delivery note** on orders to deliver (weight, "given by" and "received by" signature lines), and **Print today's payments** on the Cashier page.

## Finance officer (new role)

The admin creates the account in Staff with the role **Finance officer** (the general manager cannot). New file: **google-sheet/Finance.gs** (add it to the Apps Script project next to Code.gs and Floor.gs). Pages:

- **Finance overview**: income without VAT, costs, net profit, what goes to the government, what customers owe, what we owe; income by source; health check (food & drink cost %, staff cost %, rent %, margin); the last 12 months; return on investment (write the amount invested).
- **Taxes & government**: VAT (collected − VAT on suppliers' invoices, which the finance officer writes each month), salary income tax by the 2025 brackets (Proclamation 1395/2025: 0 / 15 / 20 / 25 / 30 / 35%, tax-free up to 2,000), pension 7% + 11%, withholding 3% (if a withholding agent), profit tax estimate for the fiscal year (30% of profit, at least 2.5% of turnover), due dates and reminders.
- **Profit by dish**: income, cost, profit and margin per dish and per meat-supply product. Cost comes from the recipe at stock prices, from the animals bought (per kg), or is written by hand.
- **Stock check**: per item, into the store / sent / arrived / sold / broken / count differences; missing quantity and value; items not counted this month.
- **All costs**: every cost incl. the employer pension, costs easy to miss (offers, breakages, missing stock, old unpaid bills), and usual monthly bills (rent, electricity, water) not written yet.
- **Owed & to pay**: what customers owe (meat supply, unpaid table bills, rooms) and what we must pay (government, salaries, bills written by the finance officer: paid bills can go straight into Expenses).
- **Monthly finance report**: one A4 report with the logo, TIN and VAT number, to print or save as PDF. The owner sees this page too.
- **Expenses**: categories now include Electricity, Water, Gas & fuel, Internet & phone, Equipment, Insurance, Bank charges, Licenses & fees, Loan repayment.

The numbers are estimates from the data in the system; the accountant confirms before declaring. Rules are in constants at the top of Finance.gs, to change if the law changes.

## General manager: parts on or off

Settings → **What the general manager can use** (admin): reports, rooms, kitchen, floor screens, stock, staff and team plan, holidays, tables layout, dishes, offers, reviews. A part that is off leaves the manager's menu (on their next page load) and the server refuses it.

## Ethiopian calendar in Amharic

New file **ethcal.js**, loaded by every page (website and admin). While a page is in Amharic:
- every date shown is written in the Ethiopian calendar (ኅዳር 25, 2019), on the website, on all staff screens and on printouts;
- report months (which stay grouped by Gregorian month) are shown as the Ethiopian dates they cover (ኅዳር 22 – ታኅሣሥ 22, 2019 ዓ.ም.);
- the rooms calendar shows Ethiopian day numbers and month names;
- date fields become Ethiopian day / month / year choices (the system still stores the Gregorian date);
- the booking confirmation email with the QR code, for a guest who booked in Amharic, gives the dates in the Ethiopian calendar.
Switching to English shows Gregorian dates again.

## Screens for each role (Settings)

In **Settings → Screens for each role** the admin picks a role and clicks a screen to turn it on or off; it is saved at once
(script property `ROLE_OFF`). A screen that is off leaves that role's menu. Unticking the role's own line switches the whole
role off: its staff can still sign in, see a short note, and the server refuses everything else (`ROLE_OFF`). The general
manager keeps the extra box below, which also blocks the server actions of each part.

## Owner and finance officer: bottom bar

The owner gets a bar at the bottom with Reports, Bulk meat orders, Meat bought and Offers to clients; Salaries and the
monthly finance report are under **⋯ More**. The finance officer's bar has **Finance reports** (Overview, Taxes,
Profit by dish, Stock check, All costs, Monthly report, as tabs on top: read only), then the places where things are
written: **Owed & to pay**, **Enter figures** (VAT on purchases, withholding agent, money invested, cost of dishes) and **Expenses**.
