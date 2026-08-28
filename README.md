# ABHI CABS — WhatsApp booking bot

A 24/7 WhatsApp cab-booking assistant. Customers book entirely inside WhatsApp
using tappable lists, pay through a Razorpay link, and get an automatic
confirmation plus a GST-compliant invoice PDF the moment payment clears. Your
team runs everything from a React console.

Built from the *Customer Application — Workflow Training Document v1.0*: the
same four trip types, via stops, surge rule, invoice types, status flow and
cancellation ladder.

---

## Architecture and why

| Choice | Reason |
|---|---|
| **MongoDB** | Conversation state is a nested draft that changes shape every time you add a trip type or field. Payment integrity comes from a unique index on `razorpay.paymentId` plus an idempotency ledger, not from SQL transactions. Your team's Postgres experience transfers; Mongoose schemas here are strict. |
| **Meta WhatsApp Cloud API** | The only provider that renders native interactive **list pickers**, which is the whole UX you asked for. MSG91 cannot; it is included as an adapter for template blasts outside the 24-hour window. |
| **Razorpay Payment Links** | No card data ever touches your server, so PCI scope stays at zero. Verified by webhook signature, with a polling reconciler as a backstop. |
| **Single Node process** | At cab-booking volume, a queue is premature. Idempotency and the cron sweeper do the work a queue would. |

```
WhatsApp ──► /webhook/whatsapp ──► FSM engine ──► Mongo
                                       │
                                       ├─► Razorpay payment link
                                       │        │
Razorpay ──► /webhook/razorpay ────────┴────────┘
                    │
                    └─► applyPayment() ──► invoice PDF ──► WhatsApp confirmation

cron */5 ──► reconcile missed payments · expire unpaid · clear stuck locks
cron  0 *──► 2-hour pickup reminders
```

---

## What the customer sees

```
hi
└─ Main menu (list)
   ├─ 🚕 Book a cab
   │    ├─ Trip type (list)      One Way · Round Trip · Local · Airport
   │    ├─ Pickup                text
   │    ├─ Drop                  text
   │    ├─ Via stops             up to 4, buttons + text
   │    ├─ Date                  list of next 7 days, or type DD-MM-YYYY
   │    ├─ Time                  list of 8 slots, or type HH:MM
   │    ├─ Return date/time      round trip only
   │    ├─ Package               local only: 4/40 · 8/80 · 12/120
   │    ├─ Flight number         airport only, skippable
   │    ├─ Passengers (list)     auto-suggests vehicle category
   │    ├─ Vehicle type (list)   Cabs · Tempo & Bus · Luxury
   │    ├─ Vehicle (list)        real computed fare on every row
   │    ├─ Invoice type          Personal (no GST) · Company (GST)
   │    ├─ Name · phone · email · company · GSTIN · driver note
   │    ├─ Summary + Confirm
   │    ├─ Payment (list)        Pay online · Pay the driver
   │    └─ Razorpay link ──► auto-confirmation + invoice PDF
   ├─ 💰 Fare estimate           same flow, stops at the price
   ├─ 📋 Check my booking        status, driver, actions
   ├─ 🧾 Download invoice
   ├─ ❌ Cancel                  shows the refund before cancelling
   ├─ 💬 Talk to our team        hands off to a human in the console
   └─ ℹ️ Rates & policies
```

`menu` resets from anywhere. `agent` reaches a human from anywhere.

---

## Setup

### 1. MongoDB

Create a free cluster at [MongoDB Atlas](https://cloud.mongodb.com), add a
database user, and allow access from anywhere (`0.0.0.0/0`) since Railway and
Render use rotating IPs. Copy the connection string into `MONGODB_URI`.

### 2. Meta WhatsApp Cloud API

1. Create a Business app at [developers.facebook.com](https://developers.facebook.com/apps).
2. Add the **WhatsApp** product. Note the **Phone number ID**.
3. Generate a **permanent** access token: Business Settings → System Users →
   add a system user with admin role → Generate token → select your app and
   grant `whatsapp_business_messaging` and `whatsapp_business_management`.
   The 24-hour token in the dashboard is for testing only.
4. Copy the **App Secret** from Settings → Basic into `META_APP_SECRET`.
5. Deploy first, then set the webhook: **Callback URL**
   `https://your-app.up.railway.app/webhook/whatsapp`, **Verify token** the
   same string you put in `META_VERIFY_TOKEN`. Subscribe to the **messages** field.

### 3. Razorpay

1. Dashboard → Settings → API Keys → generate Live keys.
2. Settings → Webhooks → Add: `https://your-app.up.railway.app/webhook/razorpay`
3. Invent a **secret** and put the same value in `RAZORPAY_WEBHOOK_SECRET`.
4. Subscribe to exactly these events:
   `payment_link.paid`, `payment.captured`, `payment.failed`, `refund.processed`

### 4. Google Maps (optional)

Enable the **Directions API** and restrict the key to your server IP. Without a
key the bot falls back to a built-in distance table covering the common
Karnataka routes, so quoting never breaks — it is just less precise.

---

## Deploy

### Railway

```bash
railway login
railway init
railway up
```

Set every variable from `server/.env.example` in the Railway dashboard. Add a
**volume** mounted at `/data` so invoice PDFs survive redeploys, and set
`INVOICE_DIR=/data/invoices`.

### Render

Push to GitHub, then **New → Blueprint** and point it at `render.yaml`. It
provisions both the server (with a 1 GB disk for invoices) and the static admin
site. Fill in the `sync: false` variables in the dashboard.

### After the first deploy

```bash
npm run seed          # loads 13 vehicles across the 3 categories
npm run create-admin  # creates your console login
```

Both read `MONGODB_URI`, so run them with your production env set — or use the
Railway/Render shell.

---

## Local development

```bash
cd server && cp .env.example .env    # fill in MONGODB_URI at minimum
npm install && npm run seed && npm run dev

cd ../client && npm install && npm run dev   # http://localhost:5173
```

To receive WhatsApp webhooks locally, tunnel: `ngrok http 8080`, then point the
Meta callback URL at the ngrok HTTPS address and set `PUBLIC_URL` to match.

---

## Admin console

| Page | What it does |
|---|---|
| Overview | Bookings today, live trips, 30-day revenue, active chats |
| Bookings | Search by ID, name, phone or city; filter by status |
| Booking detail | Move status, assign a driver, cancel with automatic refund, message the customer, open the invoice |
| Chats | Read any conversation, reply as a human, hand back to the bot |
| Vehicles | Edit per-km rates, driver bhata and airport flat fares — live for the next quote |

Every status change sends the customer a WhatsApp message automatically.

---

## How it stays up

**Duplicate deliveries.** WhatsApp retries for up to seven days on any non-2xx.
Both webhooks return 200 immediately and process in `setImmediate`. A unique
index on `WebhookEvent(provider, eventId)` rejects replays before any work happens.

**Concurrent taps.** Two fast taps would otherwise advance the FSM twice.
`session.acquire()` takes a 25-second lock per conversation; the loser is dropped.

**Missed payment webhooks.** If Razorpay's callback never lands, the cron
sweeper polls every pending link every 5 minutes and applies the payment. The
customer can also tap **Check payment**. Both funnel into `applyPayment()`,
which short-circuits if the booking is already paid.

**Double-charging.** `Booking.razorpay.paymentId` carries a unique sparse index.
If two workers race, the second `save()` fails with E11000 and is caught.

**Handler crashes.** Every inbound is wrapped. First failure retries the step;
second resets the conversation and tells the customer plainly. `uncaughtException`
exits so the platform restarts a clean process rather than serving a broken one.

**Stale locks.** A process killed mid-handler leaves `lockedAt` set. The sweeper
clears anything older than 2 minutes.

**Unpaid bookings.** Expired automatically once the pickup time passes, with a
message confirming nothing was charged.

**Fare drift.** The quote is recomputed at the confirm step. If surge started or
ended in between, the customer sees the new price before the booking is created.

---

## Verified

`node tests/logic.test.mjs` — 25 assertions with no dependencies:

- Rounding survives float noise (`15750 × 0.05` lands on exactly `787.50`)
- 5,000 booking IDs generated with zero collisions and no ambiguous characters
- Corporate GST math reproduces the reference invoice to within ₹1
- Surge is applied **before** GST, never after
- The 130 km one-way and 250 km/day round-trip floors
- All four cancellation refund bands
- All 41 FSM states have a route (no dead ends)
- Every import across 38 server files resolves to a real export

---

## Things to change before going live

1. **Set `META_APP_SECRET`.** Without it signature verification is skipped, and
   anyone who finds your webhook URL can impersonate WhatsApp.
2. **Rotate the MSG91 key** in your Apps Script — it has been in shared files.
3. **Attach a volume** for `INVOICE_DIR`, or invoices vanish on every deploy.
4. **Register your WhatsApp templates.** Free-form replies only work inside the
   24-hour window after a customer messages you. Reminders and re-engagement
   outside that window need an approved template.
5. **Confirm your real rates** in the Vehicles page. The seeded numbers are
   plausible Bangalore market rates, not yours.
6. **Set your real GSTIN** in `BUSINESS_GSTIN` — it prints on every tax invoice.
