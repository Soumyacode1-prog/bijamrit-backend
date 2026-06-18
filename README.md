# Bijamrit Backend API

Production-ready REST API for the Bijamrit makhana store.

**Stack:** Node.js + Express + TypeScript · PostgreSQL + Prisma · Razorpay · Nodemailer

## Features

- **Auth**
  - Email + password registration with **email-OTP verification**
  - **2FA** on login (email OTP) — toggleable per user
  - **Google login** (verifies Google ID token)
  - **JWT access tokens** (short-lived) + **rotating refresh tokens** in httpOnly cookies, with **reuse detection** (stolen-token protection)
- **Browse freely, login to order** — products/search are public; cart writes & orders require auth
- **Cart** (server-side, per-user) with weight variants + guest-cart merge on login
- **Wishlist** (server-side)
- **Razorpay** order creation + payment-signature verification + **webhook** (idempotent source of truth)
- **Order confirmation email** with itemised details + total
- Server-authoritative pricing & promo codes (never trusts client prices)
- helmet, CORS (credentials), rate limiting, zod validation, argon2 password hashing

---

## Quick start (local)

### 1. Start a PostgreSQL (Docker example)
```bash
docker run -d --name bij-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=bijamrit -p 5433:5432 postgres:16
```
(Or use any local/hosted Postgres and put its URL in `.env`.)

### 2. Configure env
```bash
cp .env.example .env
# generate secrets:
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # → ACCESS_TOKEN_SECRET
# set DATABASE_URL (the Docker one above is: postgresql://postgres:postgres@localhost:5433/bijamrit?schema=public)
```

### 3. Install, migrate, seed, run
```bash
npm install
npm run prisma:migrate     # creates tables
npm run seed               # inserts the 10 products
npm run dev                # http://localhost:4000
```

`GET http://localhost:4000/health` → `{ "ok": true }`

> Dev tip: if SMTP isn't configured, OTP codes are printed to the console (never in production) so you can test the auth flow.

---

## Environment variables

See `.env.example`. Key ones:

| Var | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `ACCESS_TOKEN_SECRET` | signs JWT access tokens |
| `CLIENT_ORIGIN` | comma-separated allowed frontend origins (CORS) |
| `COOKIE_DOMAIN` | e.g. `.bijamrit.com` so the refresh cookie is shared across subdomains |
| `GOOGLE_CLIENT_ID` | Google OAuth client id |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | Razorpay |
| `SMTP_*` / `MAIL_FROM` | transactional email (Brevo/Resend/SES/Gmail) |

---

## API endpoints

```
GET  /health

# Auth
POST /auth/register          { name, email, phone, password }   → emails OTP
POST /auth/verify-email      { email, code }                    → access token + sets refresh cookie
POST /auth/login             { email, password }                → { twofaRequired } or token
POST /auth/verify-2fa        { email, code }                    → access token
POST /auth/google            { idToken }                        → access token
POST /auth/refresh           (refresh cookie)                   → new access token (rotates refresh)
POST /auth/logout            (refresh cookie)
GET  /auth/me                [auth]
POST /auth/2fa               { enabled } [auth]

# Products (public)
GET  /products?category=&q=
GET  /products/:slug

# Cart [auth]
GET    /cart?promo=CODE
POST   /cart                 { productId, weight, qty }
PATCH  /cart/:id             { qty }   (qty 0 = remove)
DELETE /cart/:id
POST   /cart/merge           { items:[{productId,weight,qty}] }   (merge guest cart on login)

# Wishlist [auth]
GET    /wishlist
POST   /wishlist             { productId }
DELETE /wishlist/:productId

# Orders [auth]
POST /orders                 { address, promoCode? }   → Razorpay order
POST /orders/verify          { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature }
GET  /orders
GET  /orders/:id

# Razorpay webhook (server-to-server, signature-verified)
POST /webhook/razorpay
```

### Auth usage from the frontend
- Send `Authorization: Bearer <accessToken>` on protected calls.
- Use `fetch(..., { credentials: 'include' })` so the refresh cookie is sent.
- On a `401`, call `POST /auth/refresh`, get a new access token, retry.

---

## Payment flow (Razorpay)
1. Frontend `POST /orders` → backend recomputes totals **server-side**, creates a Razorpay order, returns `razorpayOrderId` + `razorpayKeyId` + amount.
2. Frontend opens Razorpay Checkout with that order id.
3. On success, frontend `POST /orders/verify` with the returned ids+signature → backend verifies the HMAC signature, marks the order **PAID**, clears the cart, **emails the confirmation**.
4. Razorpay also calls `POST /webhook/razorpay` (set this URL + secret in the Razorpay dashboard) — the authoritative, idempotent confirmation in case the browser closes.

---

## Deploy (recommended: Render + Neon)
1. **DB:** create a Postgres on **Neon** or **Supabase**, copy its connection string.
2. **API:** new Web Service on **Render** from this folder.
   - Build command: `npm install && npm run build && npm run prisma:deploy`
   - Start command: `npm start`
   - Env vars: all from `.env.example` (with production values).
   - Run the seed once: `npm run seed` (or via a one-off job).
   - Add custom domain `api.bijamrit.com`.
3. **CORS:** set `CLIENT_ORIGIN=https://bijamrit.com,https://www.bijamrit.com` and `COOKIE_DOMAIN=.bijamrit.com`.
4. **Razorpay dashboard:** add webhook `https://api.bijamrit.com/webhook/razorpay` with the `payment.captured` event and your `RAZORPAY_WEBHOOK_SECRET`.
5. Point the frontend's API calls to `https://api.bijamrit.com`.

---

## Security notes
- Passwords hashed with **argon2**; card data never touches the server (Razorpay handles it).
- Refresh tokens: httpOnly + Secure + SameSite, stored **hashed**, **rotated** on every use, with **family-wide revocation** on reuse.
- Payment & webhook **signatures verified**; order updates are **idempotent**.
- Rate limiting on auth/OTP; OTPs are single-use and expire.
- Secrets only in env vars (`.env` is git-ignored).
