# Fit Manager — Demo

A full demo of the Fit Manager gym management system. It includes the admin/operator panel, the trainer panel and the member portal.

It needs no server and no database. Every piece of data lives in the browser's **localStorage**, and the email system is turned off.

## Logins

Every account uses the password `demo123`.

| Panel | Address | Username |
|---|---|---|
| Admin | `/` | `admin` |
| Operator | `/` | `operator` |
| Trainer | `/trainer/` | `demo` |
| Member | `/member/` | `demo` |

## Demo data

On first open the app creates:

- **10 members**, each with full data: visits, payments, subscription history and trainer. They are in different states:
  - expired (12 days ago, and 3 days ago)
  - expiring within 3 days (2 members) and tomorrow
  - out of visits (a 12-visit subscription with 0 left)
  - paused
  - active (with trainer clients)
- 2 trainers, with training sessions (calendar) and trainer payments
- 8 products and 60 days of sales
- finance transactions, the activity log, subscription plans and the QR settings

The **DEMO** button in the bottom-left corner shows the logins and links to each panel. It also has **"დემო მონაცემების განულება"** (reset demo data), which restores the starting data.

## How it works

| File | Purpose |
|---|---|
| `assets/js/demo/store.js` | localStorage database. It also answers Firestore REST calls and the old Worker endpoints (auth, online payments) in the browser |
| `assets/js/demo/firebase-app.js`, `firebase-firestore.js` | Stand-ins for the Firebase SDK, so the app code stays unchanged |
| `assets/js/demo/seed.js` | The starting demo data |
| `assets/js/coaching.js` | Coaching: programs, nutrition, progress, check-ins and chat for the trainer and member panels |
| `assets/img/` | Logo (dark/light, full/mark only) and app icons |
| `assets/js/demo/demo-ui.js` | The DEMO panel |
| `member/demo-checkout.html` | A simulated online payment page (test mode, no charge) |

## Running locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000/

## Checks

```bash
node scripts/test-coaching.mjs
node scripts/verify-parity.mjs
```

See [COACHING.md](COACHING.md) for the coaching features and their limits.
