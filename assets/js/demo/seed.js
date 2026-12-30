/*
 * Fit Manager — demo seed data.
 * Generated once, relative to the day the demo is first opened, then kept in
 * localStorage. "Reset demo" regenerates it.
 *
 * Logins (password for every account: demo123)
 *   admin    → admin panel (ადმინისტრატორი)
 *   operator → admin panel (ოპერატორი)
 *   demo     → trainer panel (/trainer) and member portal (/member)
 */
(function () {
  'use strict';

  const DEMO_HASH = 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791'; // sha256("demo123")
  const DAY = 86400000;

  window.FMSeed = function ({ genId }) {
    const now = new Date();
    const db = {
      users: {}, trainers: {}, members: {}, transactions: {}, products: {}, check_ins: {},
      training_sessions: {}, trainer_payments: {}, activity_logs: {}, subscription_plans: {},
      gym_settings: {}, member_date_history: {}, ledger_movements: {}, ledger_purchases: {}, ledger_expenses: {}, ledger_payments: {}
    };

    // Deterministic pseudo-random so the demo looks the same after every reset.
    let seed = 42;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

    const addMonths = (date, months) => {
      const s = new Date(date); const day = s.getDate(); const t = new Date(s);
      t.setDate(1); t.setMonth(t.getMonth() + months);
      t.setDate(Math.min(day, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()));
      return t;
    };
    const endOfDay = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
    const daysFromNow = (n, h = 12, m = 0) => { const d = new Date(now.getTime() + n * DAY); d.setHours(h, m, 0, 0); return d; };
    const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const iso = (d) => new Date(d).toISOString();

    // ── Staff users ──────────────────────────────────────────────────────
    const admin = {
      firstName: 'მთავარი', lastName: 'ადმინისტრატორი', username: 'admin', personalId: '01001010101',
      email: 'admin@fitmanager.ge', passwordHash: DEMO_HASH, role: 'admin', status: 'active',
      isSystemDefault: true, createdAt: iso(daysFromNow(-200)), updatedAt: iso(daysFromNow(-200)),
      passwordUpdatedAt: iso(daysFromNow(-200))
    };
    const operator = {
      firstName: 'ნათია', lastName: 'ოპერატორი', username: 'operator', personalId: '01001020202',
      email: 'operator@fitmanager.ge', passwordHash: DEMO_HASH, role: 'operator', status: 'active',
      isSystemDefault: true, createdAt: iso(daysFromNow(-200)), updatedAt: iso(daysFromNow(-200)),
      passwordUpdatedAt: iso(daysFromNow(-200))
    };
    db.users.local_admin_default = admin;
    db.users.local_operator_default = operator;
    const staff = [
      { id: 'local_admin_default', ...admin },
      { id: 'local_operator_default', ...operator }
    ];

    // ── Subscription plans (doc id = plan type, as the app itself does) ───
    const plans = [
      { name: '12 ვარჯიში', type: '12visits', price: 70, durationDays: 30, remainingVisits: 12, active: true, order: 1 },
      { name: 'დილის ულიმიტო', type: 'morning', price: 90, durationDays: 30, remainingVisits: null, active: true, order: 2 },
      { name: 'ულიმიტო', type: 'unlimited', price: 110, durationDays: 30, remainingVisits: null, active: true, order: 3 },
      { name: 'ერთჯერადი ვიზიტი', type: 'single_visit', price: 15, durationDays: 1, remainingVisits: 1, active: true, order: 4 }
    ];
    plans.forEach((p) => { db.subscription_plans[p.type] = p; });
    const planByType = Object.fromEntries(plans.map((p) => [p.type, p]));

    // ── Gym QR config ─────────────────────────────────────────────────────
    db.gym_settings.gym_qr_config = {
      token: 'demo-' + genId(24),
      generatedAt: iso(daysFromNow(-30)),
      generatedByUserId: 'local_admin_default',
      generatedByName: 'მთავარი ადმინისტრატორი',
      isActive: true
    };

    // ── Trainers ──────────────────────────────────────────────────────────
    const trainerDemo = {
      firstName: 'ლაშა', lastName: 'ტაბიძე', phone: '599 12 34 56', username: 'demo', passwordHash: DEMO_HASH,
      photoUrl: null, status: 'active', role: 'trainer', specialization: 'ფიტნეს ტრენერი',
      createdAt: iso(daysFromNow(-180)), updatedAt: iso(daysFromNow(-180))
    };
    const trainerEka = {
      firstName: 'ეკა', lastName: 'მჭედლიძე', phone: '577 65 43 21', username: 'eka', passwordHash: DEMO_HASH,
      photoUrl: null, status: 'active', role: 'trainer', specialization: 'ფუნქციური ვარჯიში',
      createdAt: iso(daysFromNow(-150)), updatedAt: iso(daysFromNow(-150))
    };
    db.trainers.trainer_demo = trainerDemo;
    db.trainers.trainer_eka = trainerEka;
    const trainerName = { trainer_demo: 'ლაშა ტაბიძე', trainer_eka: 'ეკა მჭედლიძე' };

    // ── Members ───────────────────────────────────────────────────────────
    // endIn: days until subscription end (negative = already expired)
    const memberDefs = [
      { id: 'member_demo', firstName: 'ლუკა', lastName: 'მაისურაძე', email: 'demo@fitmanager.ge', username: 'demo', password: 'demo123',
        phone: '555 10 20 30', birthDate: '1996-04-12', personalId: '01024056789', type: '12visits', endIn: 18, remaining: 7,
        status: 'active', trainerId: 'trainer_demo', trainerIncluded: true, trainerPrice: 50, monthsHistory: 4, note: null },
      { id: genId(), firstName: 'ანა', lastName: 'ბერიძე', email: 'ana.beridze@example.com', phone: '551 22 33 44', birthDate: '1999-09-03',
        personalId: '01019034512', type: 'unlimited', endIn: -12, remaining: null, status: 'expired', monthsHistory: 3, note: 'დაინტერესებულია განახლებით' },
      { id: genId(), firstName: 'დავით', lastName: 'გელაშვილი', email: 'd.gelashvili@example.com', phone: '598 44 55 66', birthDate: '1990-01-27',
        personalId: '01008011223', type: '12visits', endIn: -3, remaining: 2, status: 'expired', monthsHistory: 2, note: null },
      { id: genId(), firstName: 'მარიამ', lastName: 'ლომიძე', email: 'mariam.lomidze@example.com', phone: '557 66 77 88', birthDate: '2001-06-15',
        personalId: '01027065544', type: 'unlimited', endIn: 3, remaining: null, status: 'active', trainerId: 'trainer_demo',
        trainerIncluded: true, trainerPrice: 60, monthsHistory: 5, note: null },
      { id: genId(), firstName: 'გიორგი', lastName: 'კაპანაძე', email: 'g.kapanadze@example.com', phone: '593 11 00 99', birthDate: '1987-11-08',
        personalId: '01005117788', type: 'morning', endIn: 3, remaining: null, status: 'active', monthsHistory: 6, note: 'მუხლის ტრავმა — ფრთხილად' },
      { id: genId(), firstName: 'ნინო', lastName: 'ჯაფარიძე', email: 'nino.japaridze@example.com', phone: '574 32 10 45', birthDate: '1994-02-19',
        personalId: '01016022334', type: 'unlimited', endIn: 1, remaining: null, status: 'active', monthsHistory: 2, note: null },
      { id: genId(), firstName: 'ლევან', lastName: 'ხარაიშვილი', email: 'levan.kh@example.com', phone: '592 87 65 43', birthDate: '1992-08-30',
        personalId: '01012089900', type: '12visits', endIn: 9, remaining: 0, status: 'active', monthsHistory: 1, note: null },
      { id: genId(), firstName: 'თამარ', lastName: 'წიკლაური', email: 'tamar.tsiklauri@example.com', phone: '568 90 12 34', birthDate: '1998-12-01',
        personalId: '01021120011', type: 'unlimited', endIn: 25, remaining: null, status: 'active', trainerId: 'trainer_demo',
        trainerIncluded: true, trainerGift: true, trainerPrice: 0, monthsHistory: 3, note: null },
      { id: genId(), firstName: 'ირაკლი', lastName: 'ნოზაძე', email: 'irakli.nozadze@example.com', phone: '595 43 21 09', birthDate: '1985-05-22',
        personalId: '01003052266', type: 'morning', endIn: 14, remaining: null, status: 'active', trainerId: 'trainer_eka',
        trainerIncluded: true, trainerPrice: 50, monthsHistory: 4, note: null },
      { id: genId(), firstName: 'სალომე', lastName: 'ქურდაძე', email: 'salome.kurdadze@example.com', phone: '579 23 45 67', birthDate: '2000-03-10',
        personalId: '01025031177', type: 'unlimited', endIn: 20, remaining: null, status: 'paused', monthsHistory: 2, note: 'შეჩერებულია — მივლინება' }
    ];

    const payMethods = ['CASH', 'TBC', 'BOG', 'CASH', 'TBC', 'TRANSFER'];
    const members = [];

    memberDefs.forEach((d, idx) => {
      const plan = planByType[d.type];
      const end = endOfDay(daysFromNow(d.endIn));
      const start = addMonths(end, -1); start.setHours(10, 0, 0, 0);
      const firstStart = addMonths(start, -(d.monthsHistory - 1));
      const handler = idx % 3 === 0 ? staff[0] : staff[1];
      const trainerCharge = d.trainerIncluded && !d.trainerGift ? (d.trainerPrice || 0) : 0;
      const price = plan.price + trainerCharge;
      const method = payMethods[idx % payMethods.length];

      const m = {
        firstName: d.firstName, lastName: d.lastName, email: d.email, phone: d.phone, birthDate: d.birthDate,
        personalId: d.personalId, note: d.note,
        subscriptionType: d.type, subscriptionPrice: price, baseSubscriptionPrice: plan.price,
        subscriptionStartDate: iso(start), subscriptionEndDate: iso(end), remainingVisits: d.remaining,
        trainerSessionIncluded: Boolean(d.trainerIncluded), trainerSessionGifted: Boolean(d.trainerGift),
        trainerSessionPrice: d.trainerIncluded ? (d.trainerPrice || 0) : 0,
        totalVisits: 0, status: d.status, lastVisit: null,
        trainerServiceEnabled: Boolean(d.trainerId), trainerId: d.trainerId || null,
        createdAt: iso(firstStart), expiringEmailSent: d.endIn >= 0 && d.endIn <= 3,
        memberCode: String(1001 + idx),
        createdByUserId: handler.id, createdByFullName: `${handler.firstName} ${handler.lastName}`,
        createdByUsername: handler.username, createdByRole: handler.role,
        lastMembershipPaymentMethod: method, lastMembershipPaymentNote: null,
        lastMembershipHandledByUserId: handler.id, lastMembershipHandledByUsername: handler.username,
        lastMembershipHandledByFullName: `${handler.firstName} ${handler.lastName}`,
        lastMembershipHandledByRole: handler.role, lastMembershipHandledAt: iso(start)
      };
      if (d.username) m.username = d.username;
      if (d.password) { m.password = d.password; m.passwordSetAt = iso(firstStart); m.mustChangePassword = false; }

      // Membership transactions: registration + monthly renewals up to the current period.
      for (let k = 0; k < d.monthsHistory; k++) {
        const periodStart = addMonths(firstStart, k);
        const txHandler = k % 2 === 0 ? handler : staff[(idx + k) % 2];
        const txMethod = k === d.monthsHistory - 1 ? method : pick(payMethods);
        const type = k === 0 ? 'membership_registration' : 'membership_renewal';
        db.transactions[genId()] = {
          actorUserId: txHandler.id, actorUsername: txHandler.username, actorFirstName: txHandler.firstName,
          actorLastName: txHandler.lastName, actorFullName: `${txHandler.firstName} ${txHandler.lastName}`,
          actorRole: txHandler.role, createdByRole: txHandler.role,
          type, category: 'membership', amount: price, memberId: d.id,
          memberName: `${d.firstName} ${d.lastName}`, personalId: d.personalId,
          subscriptionType: d.type, subscriptionName: plan.name, paymentMethod: txMethod, note: null,
          description: type === 'membership_registration' ? `ახალი აბონემენტი: ${plan.name}` : `აბონემენტის განახლება: ${plan.name}`,
          createdAt: iso(periodStart)
        };
        db.member_date_history[genId()] = {
          action: k === 0 ? 'create_member' : 'renew_member', memberId: d.id,
          memberName: `${d.firstName} ${d.lastName}`, personalId: d.personalId,
          beforeStartDate: k === 0 ? null : iso(addMonths(periodStart, -1)),
          beforeEndDate: k === 0 ? null : iso(endOfDay(periodStart)),
          afterStartDate: iso(periodStart), afterEndDate: iso(endOfDay(addMonths(periodStart, 1))),
          changedAt: iso(periodStart), meta: { source: k === 0 ? 'registration_form' : 'renew_button' }
        };
      }

      // Visits across the whole membership history.
      const visitTimes = [];
      const lastDay = Math.min(now.getTime() - DAY / 4, end.getTime());
      for (let t = firstStart.getTime() + DAY; t < lastDay; t += DAY) {
        if (d.status === 'paused' && t > now.getTime() - 10 * DAY) continue;
        if (rnd() < (d.type === '12visits' ? 0.3 : 0.45)) {
          const v = new Date(t);
          v.setHours(d.type === 'morning' ? 8 + Math.floor(rnd() * 6) : 9 + Math.floor(rnd() * 12), Math.floor(rnd() * 60), 0, 0);
          if (v.getTime() < now.getTime()) visitTimes.push(v);
        }
      }
      // Current-period visits for 12-visit plans must match the remaining balance.
      if (d.type === '12visits') {
        const used = 12 - (d.remaining || 0);
        const inPeriod = visitTimes.filter((v) => v >= start);
        const before = visitTimes.filter((v) => v < start);
        const periodVisits = [];
        const span = Math.max(1, Math.min(now.getTime(), end.getTime()) - start.getTime());
        for (let i = 0; i < used; i++) {
          const v = inPeriod[i] || new Date(start.getTime() + (span * (i + 0.5)) / used);
          periodVisits.push(v);
        }
        visitTimes.length = 0;
        visitTimes.push(...before, ...periodVisits.sort((a, b) => a - b));
      }

      let remainingCounter = d.type === '12visits' ? 12 : null;
      visitTimes.forEach((v) => {
        if (d.type === '12visits') {
          remainingCounter = v >= start ? Math.max(0, (remainingCounter ?? 12) - 1) : Math.floor(rnd() * 11);
        }
        const source = pick(['member_qr', 'admin_manual', 'admin_qr', 'member_qr']);
        const vHandler = pick(staff);
        db.check_ins[genId()] = {
          memberId: d.id, memberName: `${d.firstName} ${d.lastName}`, phone: d.phone, personalId: d.personalId,
          subscriptionStatus: 'active', subscriptionType: d.type,
          subscriptionStartDate: v >= start ? iso(start) : null, subscriptionEndDate: v >= start ? iso(end) : null,
          subscriptionPrice: price,
          remainingVisits: d.type === '12visits' ? remainingCounter : null,
          result: 'approved', reason: '', qrToken: '', checkInTime: iso(v), source,
          loggedBy: source === 'member_qr' ? `${d.firstName} ${d.lastName}` : `${vHandler.firstName} ${vHandler.lastName}`
        };
      });
      // A denied attempt for expired members.
      if (d.endIn < 0 || d.remaining === 0) {
        const v = daysFromNow(-1, 18, 20);
        db.check_ins[genId()] = {
          memberId: d.id, memberName: `${d.firstName} ${d.lastName}`, phone: d.phone, personalId: d.personalId,
          subscriptionStatus: 'expired', subscriptionType: d.type,
          subscriptionStartDate: iso(start), subscriptionEndDate: iso(end), subscriptionPrice: price,
          remainingVisits: d.remaining, result: 'denied',
          reason: d.remaining === 0 ? 'ვიზიტები ამოიწურა' : 'აბონემენტის ვადა ამოიწურა',
          qrToken: '', checkInTime: iso(v), source: 'member_qr', loggedBy: `${d.firstName} ${d.lastName}`
        };
      }

      m.totalVisits = visitTimes.length;
      m.lastVisit = visitTimes.length ? iso(visitTimes[visitTimes.length - 1]) : null;
      db.members[d.id] = m;
      members.push({ id: d.id, ...m });
    });

    // ── Products + sales ──────────────────────────────────────────────────
    const productDefs = [
      { code: '1001', name: 'წყალი 0.5ლ', price: 1.5, stock: 64, costCents: 65, minStock: 15, category: 'სასმელი' },
      { code: '1002', name: 'იზოტონიკი Powerade', price: 3.5, stock: 28, costCents: 180, minStock: 10, category: 'სასმელი' },
      { code: '1003', name: 'პროტეინის ბატონი', price: 5, stock: 35, costCents: 270, minStock: 12, category: 'კვება' },
      { code: '1004', name: 'პროტეინის შეიკი', price: 8, stock: 20, costCents: 420, minStock: 8, category: 'კვება' },
      { code: '1005', name: 'ენერგეტიკული სასმელი', price: 4, stock: 18, costCents: 210, minStock: 10, category: 'სასმელი' },
      { code: '1006', name: 'შეიკერი Fit Manager', price: 15, stock: 9, costCents: 700, minStock: 5, category: 'აქსესუარი' },
      { code: '1007', name: 'ფიტნეს ხელთათმანი', price: 25, stock: 6, costCents: 1400, minStock: 6, category: 'აქსესუარი' },
      { code: '1008', name: 'პირსახოცი', price: 12, stock: 3, costCents: 600, minStock: 5, category: 'აქსესუარი' }
    ];
    const products = productDefs.map((p) => {
      const id = genId();
      db.products[id] = { ...p, inventoryValueCents: p.stock * p.costCents, lastPurchaseCostCents: p.costCents, archived: false, imageUrl: null, sourceUrl: null, createdAt: iso(daysFromNow(-120)), updatedAt: iso(daysFromNow(-20)) };
      return { id, ...p };
    });
    for (let dayOffset = -60; dayOffset <= 0; dayOffset++) {
      const sales = Math.floor(rnd() * 4);
      for (let s = 0; s < sales; s++) {
        const p = pick(products);
        const qty = 1 + Math.floor(rnd() * 3);
        const when = daysFromNow(dayOffset, 9 + Math.floor(rnd() * 12), Math.floor(rnd() * 60));
        if (when > now) continue;
        const h = pick(staff);
        db.transactions[genId()] = {
          actorUserId: h.id, actorUsername: h.username, actorFirstName: h.firstName, actorLastName: h.lastName,
          actorFullName: `${h.firstName} ${h.lastName}`, actorRole: h.role,
          type: 'product_sale', category: 'product', amount: Math.round(p.price * qty * 100) / 100, quantity: qty,
          unitPrice: p.price, unitCostCents: p.costCents, cogsCents: p.costCents * qty, productId: p.id, productCode: p.code, productName: p.name,
          description: `პროდუქტის გაყიდვა: ${p.name}`, paymentMethod: pick(['CASH', 'TBC', 'BOG']), note: null,
          saleBatchId: genId(12), createdAt: iso(when), createdByRole: h.role
        };
      }
    }

    // Costed sample inventory history is generated only for a NEW demo database.
    // Existing browser data is never assigned these sample costs during migration.
    const ledgerDate = d => {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(d));
      return ['year', 'month', 'day'].map(k => parts.find(v => v.type === k).value).join('-');
    };
    const sampleActor = { actorUserId: 'local_admin_default', actorName: 'მთავარი ადმინისტრატორი', actorUsername: 'admin', actorRole: 'admin' };
    const purchaseDefs = [
      { id: genId(), when: daysFromNow(-40, 8), supplier: 'Fit Supply', reference: 'INV-001', items: [] },
      { id: genId(), when: daysFromNow(-10, 8), supplier: 'Active Distribution', reference: 'INV-002', items: [] }
    ];
    products.forEach(p => {
      const sales = Object.entries(db.transactions).filter(([id, t]) => t.type === 'product_sale' && t.productId === p.id).map(([id, t]) => ({ id, ...t }));
      const received = Math.min(p.stock, 20), first = Math.floor(received / 2), second = received - first;
      const opening = p.stock + sales.reduce((n, t) => n + t.quantity, 0) - received;
      let balance = opening;
      const openingAt = daysFromNow(-61, 8);
      db.ledger_movements[genId()] = { ...sampleActor, productId: p.id, productName: p.name, productCode: p.code, type: 'opening', documentId: 'demo-opening', quantity: opening, valueCents: opening * p.costCents, costCents: p.costCents, balance, balanceValueCents: balance * p.costCents, date: ledgerDate(openingAt), createdAt: iso(openingAt), note: 'დემოს საწყისი ნაშთი' };
      const events = sales.map(t => ({ when: t.createdAt, type: 'sale', id: t.id, quantity: -t.quantity, actorName: t.actorFullName, actorUserId: t.actorUserId }));
      [first, second].forEach((qty, i) => {
        if (!qty) return;
        purchaseDefs[i].items.push({ productId: p.id, productName: p.name, productCode: p.code, quantity: qty, unitCostCents: p.costCents, totalCents: qty * p.costCents });
        events.push({ when: iso(purchaseDefs[i].when), type: 'purchase', id: purchaseDefs[i].id, quantity: qty });
      });
      events.sort((a, b) => a.when.localeCompare(b.when)).forEach(event => {
        balance += event.quantity;
        db.ledger_movements[genId()] = { ...sampleActor, ...event.actorName ? { actorName: event.actorName, actorUserId: event.actorUserId } : {}, productId: p.id, productName: p.name, productCode: p.code, type: event.type, documentId: event.id, quantity: event.quantity, valueCents: event.quantity * p.costCents, costCents: p.costCents, balance, balanceValueCents: balance * p.costCents, date: ledgerDate(event.when), createdAt: event.when, note: 'სადემონსტრაციო ჩანაწერი' };
      });
    });
    purchaseDefs.forEach(p => {
      const total = p.items.reduce((n, l) => n + l.totalCents, 0);
      const doc = { id: p.id, ...sampleActor, date: ledgerDate(p.when), createdAt: iso(p.when), items: p.items, supplier: p.supplier, reference: p.reference, totalCents: total, paidCents: total, paymentMethod: 'TRANSFER', note: 'სადემონსტრაციო შესყიდვა', status: 'posted' };
      db.ledger_purchases[p.id] = doc;
      db.ledger_payments[genId()] = { ...sampleActor, date: doc.date, createdAt: doc.createdAt, kind: 'purchase', documentId: p.id, amountCents: total, direction: 'out', paymentMethod: 'TRANSFER', description: 'შესყიდვის გადახდა' };
    });
    [
      { category: 'კომუნალური', amount: 125, day: -5, method: 'TRANSFER', note: 'ელექტროენერგია · დემო' },
      { category: 'სისუფთავე', amount: 45, day: -3, method: 'CASH', note: 'დასუფთავების საშუალებები · დემო' },
      { category: 'მარკეტინგი', amount: 80, day: -1, method: 'TBC', note: 'რეკლამა · დემო' }
    ].forEach(e => {
      const id = genId(), at = daysFromNow(e.day, 11), amount = e.amount * 100;
      db.ledger_expenses[id] = { id, ...sampleActor, date: ledgerDate(at), createdAt: iso(at), category: e.category, totalCents: amount, paidCents: amount, paymentMethod: e.method, note: e.note, status: 'posted' };
      db.ledger_payments[genId()] = { ...sampleActor, date: ledgerDate(at), createdAt: iso(at), kind: 'expense', documentId: id, amountCents: amount, direction: 'out', paymentMethod: e.method, description: e.category };
    });

    // ── Trainer sessions & payments ───────────────────────────────────────
    const sessionTypes = ['ძალოვანი ვარჯიში', 'კარდიო', 'ფუნქციური', 'სტრეჩინგი', 'ზედა ტანი', 'ქვედა ტანი'];
    members.filter((m) => m.trainerServiceEnabled).forEach((m, i) => {
      for (let dOff = -28; dOff <= 14; dOff++) {
        const date = daysFromNow(dOff);
        const wd = date.getDay();
        const days = i % 2 === 0 ? [1, 3, 5] : [2, 4, 6];
        if (!days.includes(wd)) continue;
        const hour = 9 + ((i * 3 + wd) % 10);
        const id = genId();
        db.training_sessions[id] = {
          trainerId: m.trainerId, trainerName: trainerName[m.trainerId], clientId: m.id,
          clientName: `${m.firstName} ${m.lastName}`, sessionDate: ymd(date),
          startTime: `${String(hour).padStart(2, '0')}:00`, endTime: `${String(hour + 1).padStart(2, '0')}:00`,
          sessionType: pick(sessionTypes), notes: dOff < 0 && rnd() < 0.3 ? 'კარგი პროგრესი' : '',
          createdAt: iso(daysFromNow(Math.min(dOff, 0) - 2)), updatedAt: iso(daysFromNow(Math.min(dOff, 0) - 2))
        };
      }
      for (let k = 2; k >= 0; k--) {
        const monthDate = addMonths(now, -k);
        if (k === 0 && m.id === members[3].id) continue; // one client has not paid this month yet
        const paidAt = new Date(monthDate.getFullYear(), monthDate.getMonth(), 3 + i, 12);
        if (paidAt > now) continue;
        db.trainer_payments[genId()] = {
          trainerId: m.trainerId, trainerName: trainerName[m.trainerId], clientId: m.id,
          clientName: `${m.firstName} ${m.lastName}`, amount: m.trainerSessionPrice || 50,
          paymentMonth: `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, '0')}`,
          paymentDate: iso(paidAt), status: 'paid', note: m.trainerSessionGifted ? 'საჩუქარი აბონემენტთან ერთად' : '',
          createdAt: iso(paidAt), updatedAt: iso(paidAt)
        };
      }
    });

    // ── Activity log ──────────────────────────────────────────────────────
    for (let dOff = -14; dOff <= 0; dOff++) {
      staff.forEach((u, i) => {
        if (i === 0 && rnd() < 0.4) return;
        const when = daysFromNow(dOff, 8 + i * 6, Math.floor(rnd() * 50));
        if (when > now) return;
        db.activity_logs[genId()] = {
          type: 'login', actorUserId: u.id, actorUsername: u.username, actorFirstName: u.firstName,
          actorLastName: u.lastName, actorFullName: `${u.firstName} ${u.lastName}`, actorRole: u.role,
          description: 'პროგრამაში შევიდა', createdAt: iso(when)
        };
      });
    }

    return db;
  };
})();
