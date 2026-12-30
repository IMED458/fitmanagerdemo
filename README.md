# Fit Manager — Workspace 2.0 (Demo)

The administrator workspace has been rebuilt around members, sales, inventory, finance and reports. A full demo of the Fit Manager gym management system. It includes the admin/operator panel, the trainer panel and the member portal.

It needs no server and no database. Every piece of data lives in the browser's **localStorage**, and the email system is turned off.

## New administration workspace

Open `/` or `/admin/`. The homepage offers clearly marked administrator/operator demo buttons and normal username/password sign-in. The rebuilt workspace uses the existing demo database and preserves existing member and trainer records. Older records with missing purchase costs are explicitly marked incomplete.

Read **[the Georgian administration guide](docs/ADMIN-WORKSPACE.md)** for inventory, weighted-average costing, sales/returns, expenses, receivables/payables, day closing, audit, exports, backup/restore and migration limits.

`legacy.html` preserves specialized QR and card-reader tools. Its financial and membership-sale actions redirect to the new workspace so they cannot bypass the ledger.

**This remains a browser-local demonstration, not a production accounting service.** There is no shared server database, real authentication boundary, real payment processing or cross-device synchronization. Back up the browser data before moving devices or clearing site storage. A production rollout needs an authenticated transactional backend and verified opening balances.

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

The trainer, member and legacy panels retain a **DEMO** button with sample logins and links. It also has **"დემო მონაცემების განულება"** (reset demo data), which restores the starting data.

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
npm test
```

See [COACHING.md](COACHING.md) for the coaching features and their limits.
