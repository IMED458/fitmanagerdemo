# Fit Manager Coaching · trainer and member portals

This is an extension of the **existing static Fit Manager demo**, not a replacement for the gym management application.

## Existing functions preserved

- Admin and operator screens keep their routes and workflows.
- Trainer: login, overview, assigned clients, personal-session calendar, payments, password settings.
- Member: login, membership details, renewal, QR check-in, visits, payments, trainer sessions, membership status and history.
- The preserved-route checker is `node scripts/verify-parity.mjs`.

## New trainer features

| Area | Working actions |
| --- | --- |
| Programs | Build and edit plans with days, exercises, sets, reps, rest, RPE and notes; archive/activate; save reusable templates and assign them to an existing assigned member. Exercise catalog provides text suggestions; there are no instructional videos. |
| Nutrition | Make member-specific meal schedules and editable food portions with energy and protein/carb/fat estimates. Includes an indicative Georgian-friendly food list. |
| Progress | View member goals, activity level, training constraints, weight trends, measurements and photos; edit the member's profile; view an all-client attention overview. |
| Weekly check-ins | See ratings and comments and send feedback to the member. |
| Messages | Private, in-demo trainer/member conversation. |

## New member features

| Area | Working actions |
| --- | --- |
| Today | Daily training/food/weight summary; log water, sleep, steps and activity; see in-app reminders and scheduled sessions. |
| Training | View assigned training program, log sets/reps/working weights and inspect past sessions. |
| Nutrition | View assigned nutrition plan, record daily food intake and nutrition totals. |
| Progress | Log weight and waist/hip/chest measurements, review trends and goal progress, add compressed progress photos and delete entries. |
| Check-ins | Submit/update one assessment per week; view trainer feedback. |
| Messages | Exchange messages with assigned trainer. |

## Scope and access restrictions

All coaching screens use only an existing `members` record where `trainerServiceEnabled` is true and `trainerId` matches the current trainer. The trainer's list is filtered using the old `members` assignment. Member coaching data is scoped to the logged-in demo member and his/her assigned trainer. No independent trainer accounts or third-party clients are created by this feature.

The requested exclusions are respected: no video instruction, Apple Health/Android Health Connect, group coaching, challenges, remote coaching, or paid coaching package marketplace.

## Current storage boundary — important

The source project's Firestore shim `assets/js/demo/store.js` stores everything in **browser localStorage**. Therefore this is an interactive demo, not a multi-device production system. Two roles share changes only when opened on the **same browser origin and browser profile** (the `storage` event also updates other tabs). Separate devices and browsers **do not sync**. This demo's UI checks do not constitute server-side authorization and localStorage is not appropriate production storage for health details and photos.

Before real fitness-club rollout, replace browser storage with a server/database and role-verified authentication; add secure coach/client authorization on every API action, encrypted data and backup/retention/deletion practices, privacy notices and legally appropriate consent or legal basis for health-related data. Implement staff/member invite and account recovery processes. Do not use real client health data in the demo.

## Validation

```sh
node --check assets/js/coaching.js
node scripts/test-coaching.mjs
node scripts/verify-parity.mjs
```

The offline coaching test covers all 11 new pages, seeded demonstration data, cross-role message/check-in visibility, several member save operations and trainer/member assignment boundaries. These are not a complete manual end-to-end browser test.
