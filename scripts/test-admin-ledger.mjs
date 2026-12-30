/**
 * Financial invariants for the admin workspace. Run with:
 *   node scripts/test-admin-ledger.mjs
 *
 * Uses the real browser store and ledger in an isolated VM. No network, browser
 * credentials or live user data are involved. All amounts asserted are tetri.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext, createContext } from 'node:vm';
import { webcrypto } from 'node:crypto';

const ROOT = new URL('../', import.meta.url);
const DB_KEY = 'fitmanager_demo_db_v1';
const NOW = '2026-12-30T11:00:00.000Z';
const PERIOD = { from: '2026-12-01', to: '2026-12-31' };
const ACTOR = { id: 'admin-test', firstName: 'ტესტი', lastName: 'ადმინისტრატორი', username: 'admin', role: 'admin' };
const clone = value => JSON.parse(JSON.stringify(value));
const scripts = ['assets/js/demo/seed.js', 'assets/js/demo/store.js', 'assets/js/admin-ledger.js'];

class FixedDate extends Date {
  constructor(...args) { super(...(args.length ? args : [NOW])); }
  static now() { return new Date(NOW).getTime(); }
}

function harness({ collections = {}, raw, seeded = false, shared } = {}) {
  const values = shared || new Map();
  if (!shared) {
    if (raw !== undefined) values.set(DB_KEY, raw);
    else if (!seeded) values.set(DB_KEY, JSON.stringify({ version: 1, seededAt: NOW,
      collections: { products: {}, transactions: {}, users: { [ACTOR.id]: ACTOR }, members: {}, trainers: {}, ...collections } }));
  }
  const storage = {
    fail: false, writes: 0,
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) {
      if (this.fail) { const e = new Error('Simulated storage quota'); e.name = 'QuotaExceededError'; throw e; }
      this.writes++; values.set(String(key), String(value));
    },
    removeItem(key) { values.delete(key); },
    key(i) { return [...values.keys()][i] ?? null; },
    get length() { return values.size; }
  };
  const listeners = new Map();
  const window = {
    location: { origin: 'https://fitmanager.test', href: 'https://fitmanager.test/' },
    localStorage: storage,
    addEventListener(type, callback) { const set = listeners.get(type) || new Set(); set.add(callback); listeners.set(type, set); },
    removeEventListener(type, callback) { listeners.get(type)?.delete(callback); },
    dispatchEvent(event) { for (const fn of listeners.get(event.type) || []) fn(event); },
    fetch: async () => { throw new Error('Tests must not use the network'); }
  };
  const context = createContext({
    window, document: { currentScript: { src: 'https://fitmanager.test/assets/js/demo/store.js' } },
    location: window.location, localStorage: storage, crypto: webcrypto,
    console: { log() {}, warn() {}, error() {} }, Date: FixedDate,
    URL, Request, Response, Headers, TextEncoder, TextDecoder,
    setTimeout, clearTimeout, setInterval, clearInterval,
    navigator: {}, CustomEvent: class { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } }
  });
  for (const path of scripts) runInContext(readFileSync(new URL(path, ROOT), 'utf8'), context, { filename: path });
  const ledger = window.FMLedger;
  assert.ok(ledger, 'FMLedger is registered');
  ledger.initialize();
  return { ledger, store: window.FMStore, storage, values, context, window,
    bytes: () => values.get(DB_KEY),
    reload: () => harness({ shared: values }) };
}

const idOf = value => typeof value === 'string' ? value : value?.id;
function createProduct(h, patch = {}) {
  const result = h.ledger.createProduct({ code: 'WATER', name: 'წყალი', category: 'სასმელები', price: 5, cost: 0, stock: 0, minStock: 3, date: '2026-12-01', ...patch }, ACTOR);
  const id = idOf(result);
  assert.ok(id, 'Created product returns an id');
  return id;
}
function purchase(h, productId, quantity, unitCost, patch = {}) {
  return h.ledger.purchase({ items: [{ productId, quantity, unitCost }], supplier: 'ტესტი მომწოდებელი', reference: 'INV-TEST', date: '2026-12-15', paymentMethod: 'CASH', ...patch }, ACTOR);
}
function sell(h, productId, quantity, unitPrice, patch = {}) {
  return h.ledger.sell({ items: [{ productId, quantity, unitPrice }], discount: 0, paymentMethod: 'CASH', date: '2026-12-20', customerName: 'ტესტი მომხმარებელი', ...patch }, ACTOR);
}
function product(h, id) { return h.ledger.products().find(p => p.id === id); }
function rejectWithoutMutation(h, fn, label) {
  const before = h.bytes();
  assert.throws(fn, undefined, label);
  assert.equal(h.bytes(), before, `${label}: persisted database remains unchanged`);
}

/** Minimal DOM surface lets the actual controller initialize for transaction
 * unit tests. It does not simulate layout or claim to replace browser QA.
 */
function workspaceTransactions(h) {
  class Element {
    constructor() { this.innerHTML = ''; this.textContent = ''; this.value = ''; this.dataset = {}; this.hidden = false; this.open = false; this.style = {}; this.nodes = []; this.attrs = new Map(); }
    classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    addEventListener() {} removeEventListener() {} focus() {} remove() {} click() {}
    append(...children) { this.nodes.push(...children); }
    appendChild(child) { this.nodes.push(child); return child; }
    prepend(...children) { this.nodes.unshift(...children); }
    setAttribute(name, value) { this.attrs.set(name, value); }
    getAttribute(name) { return this.attrs.get(name) || null; }
    querySelector() { return null; } querySelectorAll() { return []; }
    closest() { return null; } showModal() { this.open = true; } close() { this.open = false; }
  }
  const elements = new Map();
  for (const id of ['login', 'app', 'sidebar', 'topbar', 'page', 'modal', 'toasts', 'nav-overlay']) elements.set('#' + id, new Element());
  h.context.document = {
    querySelector(selector) { return elements.get(selector) || null; }, querySelectorAll() { return []; },
    getElementById(id) { return elements.get('#' + id) || null; },
    createElement() { return new Element(); }, addEventListener() {},
    body: new Element(), head: new Element(), activeElement: null, title: ''
  };
  h.context.location.hash = ''; h.context.location.protocol = 'https:';
  h.context.history = { replaceState() {} };
  h.context.sessionStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
  h.context.setTimeout = () => 0; h.context.clearTimeout = () => {};
  h.window.scrollTo = () => {}; h.window.print = () => {};
  const source = readFileSync(new URL('assets/js/admin-workspace.js', ROOT), 'utf8');
  const exposed = source.replace(/\}\)\(\);\s*$/, "window.__workspaceTransactions = { saveMember, setActor(value) { actor = value; }, setFormKey(value) { formKey = value; } };\n})();");
  assert.notEqual(exposed, source, 'Workspace transaction test exports are installed in memory only');
  runInContext(exposed, h.context, { filename: 'assets/js/admin-workspace.js' });
  const controller = h.window.__workspaceTransactions;
  assert.ok(controller, 'Actual workspace controller initialized');
  controller.setActor(ACTOR);
  return controller;
}

const memberPlan = { name: '12 ვარჯიში', type: '12visits', price: 70, durationDays: 30, remainingVisits: 12, active: true };
const memberValues = patch => ({ firstName: 'სატესტო', lastName: 'წევრი', phone: '555 10 20 33', email: '', personalId: '', trainerId: '',
  planId: '12visits', amount: '70', paidAmount: '', paymentMethod: 'CASH', startDate: '2026-12-30', note: '', trainerSession: 'none', trainerFee: '0', ...patch });
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('weighted-average inventory, cost of sales, expenses and reload', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 10, 2); purchase(h, id, 10, 4);
  assert.equal(product(h, id).stock, 20);
  assert.equal(product(h, id).costCents, 300);
  assert.equal(product(h, id).inventoryValueCents, 6000);
  sell(h, id, 5, 5);
  let s = h.ledger.summary(PERIOD);
  assert.equal(s.revenueCents, 2500);
  assert.equal(s.cogsCents, 1500);
  assert.equal(s.grossProfitCents, 1000);
  assert.equal(s.netProfitCents, 1000, 'Purchases are not expensed a second time');
  assert.equal(product(h, id).stock, 15);
  assert.equal(product(h, id).inventoryValueCents, 4500);
  h.ledger.expense({ category: 'სხვა', amount: 2, date: '2026-12-21', paymentMethod: 'CASH', note: 'ტესტის ხარჯი' }, ACTOR);
  s = h.reload().ledger.summary(PERIOD);
  assert.equal(s.expenseCents, 200);
  assert.equal(s.netProfitCents, 800);
});

test('historic sale price/cost snapshots survive later product edits and purchases', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 10, 2);
  const saleId = idOf(sell(h, id, 2, 5));
  const before = h.ledger.summary(PERIOD);
  h.ledger.updateProduct(id, { price: 19, name: 'წყალი ახალი სახელით' }, ACTOR);
  purchase(h, id, 10, 8, { date: '2026-12-22' });
  const after = h.ledger.summary(PERIOD);
  assert.equal(after.revenueCents, before.revenueCents);
  assert.equal(after.cogsCents, before.cogsCents);
  assert.equal(after.netProfitCents, before.netProfitCents);
  assert.ok(h.ledger.operations(PERIOD).some(r => r.id === saleId), 'Posted sale remains in operations');
});

test('returns reverse original amounts and cost, restore stock, reject excess', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 20, 3);
  const saleId = idOf(sell(h, id, 5, 5));
  h.ledger.updateProduct(id, { price: 99 }, ACTOR);
  h.ledger.returnSale({ saleId, items: [{ productId: id, quantity: 1 }], reason: 'დაზიანებული შეფუთვა', date: '2026-12-23' }, ACTOR);
  const s = h.ledger.summary(PERIOD);
  assert.equal(s.revenueCents, 2000);
  assert.equal(s.cogsCents, 1200);
  assert.equal(s.grossProfitCents, 800);
  assert.equal(product(h, id).stock, 16);
  assert.equal(product(h, id).inventoryValueCents, 4800);
  rejectWithoutMutation(h, () => h.ledger.returnSale({ saleId, items: [{ productId: id, quantity: 5 }], reason: 'არასწორი რაოდენობა', date: '2026-12-23' }, ACTOR), 'Cannot return more than the unreturned sale quantity');
});

test('idempotent posting cannot duplicate a sale or its stock movement', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 10, 2);
  const payload = { idempotencyKey: 'sale-one-request' };
  const first = sell(h, id, 2, 5, payload);
  const bytes = h.bytes();
  const again = sell(h, id, 2, 5, payload);
  assert.equal(idOf(again), idOf(first));
  assert.equal(product(h, id).stock, 8);
  assert.equal(h.ledger.summary(PERIOD).revenueCents, 1000);
  assert.equal(h.bytes(), bytes, 'Duplicate request produces no second write or audit row');
  rejectWithoutMutation(h, () => sell(h, id, 3, 5, payload), 'Same request key cannot post changed financial input');
});

test('invalid quantities, values and overselling are rejected before persistence', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 3, 2);
  for (const qty of [0, -1, 0.5, NaN, Infinity, 4]) {
    rejectWithoutMutation(h, () => sell(h, id, qty, 5), `Invalid sale quantity ${qty}`);
  }
  for (const amount of [-1, NaN, Infinity]) {
    rejectWithoutMutation(h, () => purchase(h, id, 1, amount), `Invalid unit purchase cost ${amount}`);
    rejectWithoutMutation(h, () => sell(h, id, 1, amount), `Invalid selling price ${amount}`);
  }
  rejectWithoutMutation(h, () => sell(h, id, 1, 5, { discount: 6 }), 'Discount cannot exceed gross sale');
  rejectWithoutMutation(h, () => purchase(h, 'missing-product', 1, 2), 'Unknown product cannot be received');
});

test('storage failure rolls back product, sale, payment and audit together', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 10, 2);
  const bytes = h.bytes(); const snapshot = JSON.stringify(h.store.export());
  h.storage.fail = true;
  assert.throws(() => sell(h, id, 2, 5), undefined, 'Quota failure is surfaced to caller');
  h.storage.fail = false;
  assert.equal(h.bytes(), bytes);
  assert.equal(JSON.stringify(h.store.export()), snapshot, 'In-memory store is rolled back too');
  assert.equal(product(h, id).stock, 10);
  assert.equal(h.reload().ledger.summary(PERIOD).revenueCents, 0);
});

test('migration preserves old records and flags unknown historical costs', () => {
  const oldProduct = { name: 'ძველი პროდუქტი', code: 'OLD', price: 5, stock: 7, createdAt: '2026-10-10T08:00:00Z' };
  const oldSale = { type: 'product_sale', category: 'product', productId: 'old-product', productName: oldProduct.name, quantity: 2, unitPrice: 5, amount: 10, paymentMethod: 'CASH', createdAt: '2026-12-15T08:00:00Z' };
  const h = harness({ collections: { products: { 'old-product': oldProduct }, transactions: { 'old-sale': oldSale }, members: { retained: { firstName: 'ანა' } } } });
  assert.equal(product(h, 'old-product').stock, 7);
  assert.equal(product(h, 'old-product').costCents, null);
  assert.deepEqual(clone(h.store.get('transactions', 'old-sale')), oldSale);
  assert.equal(h.store.get('members', 'retained').firstName, 'ანა');
  const s = h.ledger.summary(PERIOD);
  assert.equal(s.revenueCents, 1000);
  assert.ok(s.unknownCostCount > 0);
  assert.equal(s.netProfitCents, null, 'Unknown historic cost must not become fictitious profit');
  assert.equal(s.grossProfitCents, null);
  const bytes = h.bytes(); h.ledger.initialize();
  assert.equal(h.bytes(), bytes, 'Migration is repeatable without duplicate openings');
});

test('Tbilisi day boundaries determine report membership independently of host timezone', () => {
  const h = harness({ collections: { transactions: {
    before: { type: 'membership_renewal', category: 'membership', amount: 5, paymentMethod: 'CASH', createdAt: '2026-12-29T19:59:59.999Z' },
    inside: { type: 'membership_renewal', category: 'membership', amount: 7, paymentMethod: 'CASH', createdAt: '2026-12-29T20:00:00.000Z' },
    last: { type: 'membership_renewal', category: 'membership', amount: 11, paymentMethod: 'CASH', createdAt: '2026-12-30T19:59:59.999Z' },
    after: { type: 'membership_renewal', category: 'membership', amount: 13, paymentMethod: 'CASH', createdAt: '2026-12-30T20:00:00.000Z' }
  } } });
  const s = h.ledger.summary({ from: '2026-12-30', to: '2026-12-30' });
  assert.equal(s.membershipRevenueCents, 1800);
  assert.equal(s.revenueCents, 1800);
});

test('partial payments keep receivables/payables separate from profitability', () => {
  const h = harness(); const id = createProduct(h);
  const purchaseId = idOf(purchase(h, id, 10, 2, { paidAmount: 5 }));
  const saleId = idOf(sell(h, id, 2, 5, { paidAmount: 3 }));
  let s = h.ledger.summary(PERIOD);
  assert.equal(s.revenueCents, 1000);
  assert.equal(s.cogsCents, 400);
  assert.equal(s.receivableCents, 700);
  assert.equal(s.payableCents, 1500);
  h.ledger.settle({ kind: 'sale', id: saleId, amount: 7, paymentMethod: 'CASH', date: '2026-12-24' }, ACTOR);
  h.ledger.settle({ kind: 'purchase', id: purchaseId, amount: 15, paymentMethod: 'TRANSFER', date: '2026-12-24' }, ACTOR);
  s = h.ledger.summary(PERIOD);
  assert.equal(s.receivableCents, 0);
  assert.equal(s.payableCents, 0);
  assert.equal(s.revenueCents, 1000, 'Settlement must not count revenue twice');
  assert.equal(s.netProfitCents, 600);
  rejectWithoutMutation(h, () => h.ledger.settle({ kind: 'sale', id: saleId, amount: 1, paymentMethod: 'CASH', date: '2026-12-24' }, ACTOR), 'Overpayment rejected');
});

test('stock adjustment requires a reason and cannot make stock negative', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 5, 2);
  rejectWithoutMutation(h, () => h.ledger.adjustStock({ productId: id, quantity: -1, reason: '', date: '2026-12-25' }, ACTOR), 'Adjustment reason required');
  rejectWithoutMutation(h, () => h.ledger.adjustStock({ productId: id, quantity: -6, reason: 'დაზიანება', date: '2026-12-25' }, ACTOR), 'Cannot adjust below zero');
  h.ledger.adjustStock({ productId: id, quantity: -1, reason: 'დაზიანება', date: '2026-12-25' }, ACTOR);
  assert.equal(product(h, id).stock, 4);
  assert.ok(h.ledger.movements(id).some(m => m.reason === 'დაზიანება' || m.note === 'დაზიანება'), 'Movement retains adjustment reason');
});

test('archive preserves financial history and rejects further sales', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 1, 2);
  rejectWithoutMutation(h, () => h.ledger.updateProduct(id, { archived: true }, ACTOR), 'Product with stock cannot be archived');
  sell(h, id, 1, 5);
  h.ledger.updateProduct(id, { archived: true }, ACTOR);
  assert.equal(h.ledger.summary(PERIOD).revenueCents, 500);
  rejectWithoutMutation(h, () => sell(h, id, 1, 5), 'Archived item cannot be sold');
  assert.ok(h.ledger.movements(id).length > 0);
});

test('financial posting includes an actor, effective date and actual creation time', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 5, 2);
  const saleId = idOf(sell(h, id, 1, 5));
  const row = h.ledger.operations(PERIOD).find(r => r.id === saleId);
  assert.ok(row, 'Sale is visible in the selected period');
  assert.ok(JSON.stringify(row).includes('2026-12-20'), 'Effective date retained');
  assert.ok(JSON.stringify(row).includes(ACTOR.id) || JSON.stringify(row).includes(ACTOR.firstName), 'Operator retained');
  const raw = JSON.stringify(h.store.export());
  assert.ok(raw.includes(NOW), 'Recorded timestamp is independent from effective date');
});

test('backup restore rejects invalid structures and restores valid records', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 10, 2); sell(h, id, 2, 5);
  const backup = h.ledger.exportData();
  for (const bad of [null, [], {}, { version: 1, collections: [] }, { version: 1, collections: { products: [] } }]) {
    rejectWithoutMutation(h, () => h.ledger.restoreData(bad, ACTOR), 'Malformed backup rejected');
  }
  const corruptStock = clone(backup); corruptStock.data.collections.products[id].stock = -10;
  rejectWithoutMutation(h, () => h.ledger.restoreData(corruptStock, ACTOR), 'Negative stock inside otherwise valid backup rejected');
  const corruptSale = clone(backup); Object.values(corruptSale.data.collections.ledger_sales)[0].totalCents = 1;
  rejectWithoutMutation(h, () => h.ledger.restoreData(corruptSale, ACTOR), 'Inconsistent sale total inside otherwise valid backup rejected');
  const orphanedPayment = clone(backup); Object.values(orphanedPayment.data.collections.ledger_payments)[0].documentId = 'missing-document';
  rejectWithoutMutation(h, () => h.ledger.restoreData(orphanedPayment, ACTOR), 'Payment without its financial document rejected');
  const orphanedProjection = clone(backup); Object.values(orphanedProjection.data.collections.transactions)[0].ledgerSaleId = 'missing-sale';
  rejectWithoutMutation(h, () => h.ledger.restoreData(orphanedProjection, ACTOR), 'Legacy projection without its sale rejected');
  sell(h, id, 1, 5, { date: '2026-12-25' });
  assert.equal(product(h, id).stock, 7);
  h.ledger.restoreData(backup, ACTOR);
  assert.equal(product(h, id).stock, 8);
  assert.equal(h.ledger.summary(PERIOD).revenueCents, 1000);
  assert.ok(h.values.get('fitmanager_before_restore_v2'), 'Prior database recovery copy saved before replacement');
});

test('fresh demo seed supplies consistent known-cost sample records', () => {
  const h = harness({ seeded: true });
  assert.equal(h.ledger.products().length, 8);
  assert.ok(h.store.list('members').length >= 10);
  const s = h.ledger.summary(PERIOD);
  assert.ok(Number.isFinite(s.revenueCents));
  assert.ok(Number.isFinite(s.cogsCents));
  assert.ok(h.ledger.products().every(p => p.costCents === null || p.costCents >= 0));
});

test('discounted multi-step returns conserve every tetri of revenue and cost', () => {
  const h = harness(); const id = createProduct(h, { price: 1 });
  purchase(h, id, 1, 0.01); purchase(h, id, 2, 0.02);
  const saleId = idOf(sell(h, id, 3, 1, { discount: 0.01 }));
  for (const date of ['2026-12-21', '2026-12-22', '2026-12-23']) {
    h.ledger.returnSale({ saleId, items: [{ productId: id, quantity: 1 }], reason: 'ეტაპობრივი დაბრუნება', date }, ACTOR);
  }
  const s = h.ledger.summary(PERIOD);
  assert.equal(s.revenueCents, 0);
  assert.equal(s.cogsCents, 0);
  assert.equal(s.netProfitCents, 0);
  assert.equal(product(h, id).stock, 3);
  assert.equal(product(h, id).inventoryValueCents, 5);
  const refunds = h.store.list('ledger_returns').map(r => r.data);
  assert.equal(refunds.reduce((sum, r) => sum + r.totalCents, 0), 299);
  assert.equal(refunds.reduce((sum, r) => sum + r.cogsCents, 0), 5);
});

test('cart discount rounding never gives a free final line a negative amount', () => {
  const h = harness();
  const a = createProduct(h, { code: 'PENNY-A', price: 0.01, stock: 1, cost: 0 });
  const b = createProduct(h, { code: 'PENNY-B', price: 0.01, stock: 1, cost: 0 });
  const free = createProduct(h, { code: 'FREE', price: 0, stock: 1, cost: 0 });
  const sale = h.ledger.sell({ items: [{ productId: a, quantity: 1, unitPrice: 0.01 }, { productId: b, quantity: 1, unitPrice: 0.01 }, { productId: free, quantity: 1, unitPrice: 0 }], discount: 0.01, paymentMethod: 'CASH', date: '2026-12-20' }, ACTOR);
  assert.ok(sale.items.every(line => line.totalCents >= 0));
  assert.equal(sale.items.reduce((sum, line) => sum + line.totalCents, 0), 1);
  assert.equal(sale.items.find(line => line.productId === free).totalCents, 0);
  assert.equal(h.ledger.summary(PERIOD).revenueCents, 1);
});

test('return on an unpaid sale reduces debt before refunding collected cash', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 10, 2);
  const saleId = idOf(sell(h, id, 2, 5, { paidAmount: 3 }));
  const first = h.ledger.returnSale({ saleId, items: [{ productId: id, quantity: 1 }], reason: 'ნაწილობრივი დაბრუნება', date: '2026-12-21' }, ACTOR);
  assert.equal(first.refundCents, 0);
  assert.equal(h.ledger.summary(PERIOD).receivableCents, 200);
  const last = h.ledger.returnSale({ saleId, items: [{ productId: id, quantity: 1 }], reason: 'სრული დაბრუნება', date: '2026-12-22' }, ACTOR);
  assert.equal(last.refundCents, 300, 'Refund never exceeds money actually received');
  assert.equal(h.ledger.summary(PERIOD).receivableCents, 0);
  assert.equal(h.ledger.summary(PERIOD).revenueCents, 0);
});

test('return, outstanding settlement and final return reconcile revenue and cash exactly', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 10, 2);
  const saleId = idOf(sell(h, id, 2, 5, { paidAmount: 3 }));
  h.ledger.returnSale({ saleId, items: [{ productId: id, quantity: 1 }], reason: 'ერთი პროდუქტი დაბრუნდა', date: '2026-12-21' }, ACTOR);
  assert.equal(h.ledger.summary(PERIOD).receivableCents, 200);
  h.ledger.settle({ kind: 'sale', id: saleId, amount: 2, paymentMethod: 'CASH', date: '2026-12-22' }, ACTOR);
  let s = h.ledger.summary(PERIOD);
  assert.equal(s.receivableCents, 0);
  assert.equal(s.revenueCents, 500);
  assert.equal(s.cashInCents, 500);
  const finalReturn = h.ledger.returnSale({ saleId, items: [{ productId: id, quantity: 1 }], reason: 'მეორე პროდუქტიც დაბრუნდა', date: '2026-12-23' }, ACTOR);
  assert.equal(finalReturn.refundCents, 500);
  s = h.ledger.summary(PERIOD);
  assert.equal(s.revenueCents, 0);
  assert.equal(s.cogsCents, 0);
  assert.equal(s.receivableCents, 0);
  assert.equal(s.cashInCents, 500);
  assert.equal(s.cashOutCents, 2500, '20 GEL purchase plus 5 GEL refund');
  assert.equal(product(h, id).stock, 10);
});

test('legacy compatibility projections are counted exactly once in the new ledger', () => {
  const h = harness(); const a = createProduct(h); const b = createProduct(h, { code: 'OTHER', name: 'მეორე პროდუქტი', price: 10 });
  purchase(h, a, 5, 2); purchase(h, b, 5, 4);
  const sale = h.ledger.sell({ items: [{ productId: a, quantity: 2, unitPrice: 5 }, { productId: b, quantity: 2, unitPrice: 10 }], paymentMethod: 'CASH', date: '2026-12-20' }, ACTOR);
  const projected = h.store.list('transactions').filter(r => r.data.ledgerSaleId === sale.id);
  assert.equal(projected.length, 2, 'One legacy-compatible transaction per sold product');
  const normalized = h.ledger.operations(PERIOD).filter(r => r.type === 'sale');
  assert.equal(normalized.length, 1, 'New reports use the sale document only');
  assert.equal(normalized[0].id, sale.id);
  const s = h.ledger.summary(PERIOD);
  assert.equal(s.revenueCents, 3000);
  assert.equal(s.cogsCents, 1200);
  assert.equal(s.saleCount, 1);
  assert.equal(s.productUnitsSold, 4);
});

test('full fresh-seed backup round-trips members, products, ledger and finance', () => {
  const h = harness({ seeded: true });
  const before = h.ledger.exportData();
  const summaryBefore = clone(h.ledger.summary(PERIOD));
  const membersBefore = clone(h.store.list('members'));
  const trainersBefore = clone(h.store.list('trainers'));
  const productsBefore = clone(h.ledger.products());
  assert.ok(h.ledger.validateSnapshot(before));
  const id = createProduct(h, { code: 'RESTORE-TEST', name: 'აღდგენის ტესტი', stock: 1, cost: 2, date: '2026-12-30' });
  sell(h, id, 1, 5, { date: '2026-12-30' });
  assert.equal(h.ledger.products().length, productsBefore.length + 1);
  h.ledger.restoreData(before, ACTOR);
  assert.deepEqual(clone(h.ledger.products()), productsBefore);
  assert.deepEqual(clone(h.store.list('members')), membersBefore);
  assert.deepEqual(clone(h.store.list('trainers')), trainersBefore);
  assert.deepEqual(clone(h.ledger.summary(PERIOD)), summaryBefore);
  const reloaded = h.reload();
  assert.deepEqual(clone(reloaded.ledger.summary(PERIOD)), summaryBefore);
});

test('failure in the second cart item leaves every item and financial record unchanged', () => {
  const h = harness(); const a = createProduct(h); const b = createProduct(h, { code: 'OTHER', name: 'მეორე პროდუქტი' });
  purchase(h, a, 5, 2); purchase(h, b, 1, 2);
  rejectWithoutMutation(h, () => h.ledger.sell({ items: [{ productId: a, quantity: 2, unitPrice: 5 }, { productId: b, quantity: 2, unitPrice: 5 }], date: '2026-12-20', paymentMethod: 'CASH' }, ACTOR), 'Multi-item transaction fails atomically');
  assert.equal(product(h, a).stock, 5);
  assert.equal(product(h, b).stock, 1);
  assert.equal(h.ledger.summary(PERIOD).revenueCents, 0);
});

test('sequential stale-tab writes refresh the persisted stock before posting', () => {
  const first = harness(); const id = createProduct(first);
  purchase(first, id, 10, 2);
  const second = first.reload();
  sell(first, id, 3, 5);
  sell(second, id, 2, 5);
  assert.equal(product(second, id).stock, 5, 'Second tab uses newly committed first-tab stock');
  sell(first, id, 1, 5);
  assert.equal(product(first, id).stock, 4);
  assert.equal(first.ledger.summary(PERIOD).revenueCents, 3000);
});

test('invalid, future and reverse-chronological stock dates are rejected', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 10, 2);
  for (const date of ['not-a-date', '2026-02-30', '2027-01-01', '2026-12-14']) {
    rejectWithoutMutation(h, () => sell(h, id, 1, 5, { date }), `Invalid stock operation date ${date}`);
  }
});

test('operator can sell but cannot perform administrator financial mutations', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 10, 2);
  const operator = { ...ACTOR, id: 'operator-test', username: 'operator', role: 'operator' };
  rejectWithoutMutation(h, () => h.ledger.purchase({ items: [{ productId: id, quantity: 1, unitCost: 1 }], supplier: 'Supplier', date: '2026-12-20' }, operator), 'Operator purchase blocked');
  rejectWithoutMutation(h, () => h.ledger.expense({ category: 'სხვა', amount: 2, date: '2026-12-20' }, operator), 'Operator expense blocked');
  rejectWithoutMutation(h, () => h.ledger.adjustStock({ productId: id, quantity: -1, reason: 'ტესტი', date: '2026-12-20' }, operator), 'Operator adjustment blocked');
  h.ledger.sell({ items: [{ productId: id, quantity: 1, unitPrice: 5 }], paymentMethod: 'CASH', date: '2026-12-20' }, operator);
  assert.equal(product(h, id).stock, 9);
});

test('closed-day posting is blocked without erasing the original closing', () => {
  const h = harness(); const id = createProduct(h);
  purchase(h, id, 10, 2); sell(h, id, 2, 5);
  h.ledger.closeDay({ date: '2026-12-20', openingCash: 0, actualCash: 10, note: 'ნაღდი ფული შემოწმებულია' }, ACTOR);
  rejectWithoutMutation(h, () => sell(h, id, 1, 5), 'Sale into closed date rejected');
  rejectWithoutMutation(h, () => h.ledger.expense({ category: 'სხვა', amount: 1, date: '2026-12-20' }, ACTOR), 'Expense into closed date rejected');
  assert.equal(h.store.list('ledger_closings').length, 1);
});

test('actual member registration records base plus paid trainer fee and partial payment atomically', () => {
  const h = harness({ collections: { subscription_plans: { '12visits': memberPlan } } });
  const ui = workspaceTransactions(h); ui.setFormKey('member-paid-addon');
  const m = ui.saveMember(memberValues({ trainerSession: 'paid', trainerFee: '50', paidAmount: '20' }), undefined, 'new');
  assert.equal(m.baseSubscriptionPrice, 70);
  assert.equal(m.subscriptionPrice, 120);
  assert.equal(m.trainerSessionIncluded, true);
  assert.equal(m.trainerSessionGifted, false);
  assert.equal(m.trainerSessionPrice, 50);
  assert.equal(m.remainingVisits, 12);
  const tx = h.store.list('transactions')[0].data;
  assert.equal(tx.amount, 120);
  assert.equal(tx.paidAmount, 20);
  assert.equal(tx.initialPaidAmount, 20);
  assert.equal(tx.baseSubscriptionPrice, 70);
  let s = h.ledger.summary(PERIOD);
  assert.equal(s.membershipRevenueCents, 12000);
  assert.equal(s.cashInCents, 2000);
  assert.equal(s.receivableCents, 10000);
  ui.setFormKey('member-renew-without-addon');
  const renewed = ui.saveMember(memberValues({ startDate: '2027-01-29', trainerSession: 'none', trainerFee: '0' }), m.id, 'renew');
  assert.equal(renewed.baseSubscriptionPrice, 70);
  assert.equal(renewed.subscriptionPrice, 70);
  assert.equal(renewed.trainerSessionIncluded, false);
  assert.equal(renewed.trainerSessionGifted, false);
  assert.equal(renewed.trainerSessionPrice, 0);
  s = h.ledger.summary(PERIOD);
  assert.equal(s.membershipRevenueCents, 19000, 'Renewal revenue includes the explicit new price only');
  assert.equal(s.receivableCents, 10000, 'Unpaid earlier registration is not overwritten by renewal');
});

test('gifted trainer addon preserves its terms without increasing the charged subscription', () => {
  const h = harness({ collections: { subscription_plans: { '12visits': memberPlan } } });
  const ui = workspaceTransactions(h); ui.setFormKey('member-gift-addon');
  const m = ui.saveMember(memberValues({ trainerSession: 'gift', trainerFee: '50' }), undefined, 'new');
  assert.equal(m.baseSubscriptionPrice, 70);
  assert.equal(m.subscriptionPrice, 70);
  assert.equal(m.trainerSessionIncluded, true);
  assert.equal(m.trainerSessionGifted, true);
  assert.equal(m.trainerSessionPrice, 50);
  assert.equal(h.ledger.summary(PERIOD).membershipRevenueCents, 7000);
  const before = h.bytes();
  ui.setFormKey('member-overpayment');
  assert.throws(() => ui.saveMember(memberValues({ phone: '555 10 20 34', paidAmount: '71' }), undefined, 'new'));
  assert.equal(h.bytes(), before, 'Invalid registration leaves member, payment and audit unchanged');
});

test('closed day blocks new membership revenue in the actual workspace controller', () => {
  const h = harness({ collections: { subscription_plans: { '12visits': memberPlan } } });
  const ui = workspaceTransactions(h); ui.setFormKey('member-after-close');
  h.ledger.closeDay({ date: '2026-12-30', openingCash: 0, actualCash: 0, note: 'დახურული დღე' }, ACTOR);
  rejectWithoutMutation(h, () => ui.saveMember(memberValues({}), undefined, 'new'), 'Member registration into closed day rejected atomically');
  assert.equal(h.store.list('members').length, 0);
  assert.equal(h.ledger.summary(PERIOD).revenueCents, 0);
});

test('verified current opening cost values unknown stock without inventing historical profit', () => {
  const historicSale = { type: 'product_sale', category: 'product', productId: 'old-product', productName: 'ძველი პროდუქტი', quantity: 2, unitPrice: 5, amount: 10, paymentMethod: 'CASH', createdAt: '2026-12-15T08:00:00Z' };
  const h = harness({ collections: { products: { 'old-product': { name: 'ძველი პროდუქტი', code: 'OLD', price: 5, stock: 10 } }, transactions: { historic: historicSale } } });
  assert.equal(product(h, 'old-product').costCents, null);
  h.ledger.setOpeningCost({ productId: 'old-product', unitCost: 3, reason: 'მიმდინარე ნაშთის ღირებულება გადამოწმებულია მიღების საბუთით', date: '2026-12-30', idempotencyKey: 'verified-opening' }, ACTOR);
  const p = product(h, 'old-product');
  assert.equal(p.stock, 10);
  assert.equal(p.costCents, 300);
  assert.equal(p.inventoryValueCents, 3000);
  const valuation = h.ledger.movements('old-product').find(m => m.type === 'opening_valuation');
  assert.ok(valuation, 'Verification leaves an explicit valuation movement');
  assert.equal(valuation.quantity, 0, 'Valuation does not create stock');
  assert.equal(h.ledger.summary({ from: '2026-12-30', to: '2026-12-30' }).netProfitCents, 0, 'Opening valuation is not income');
  assert.equal(h.ledger.summary(PERIOD).netProfitCents, null, 'Old unknown sale cost stays unknown');
  assert.deepEqual(clone(h.store.get('transactions', 'historic')), historicSale);
  sell(h, 'old-product', 2, 5, { date: '2026-12-30' });
  const current = h.reload().ledger.summary({ from: '2026-12-30', to: '2026-12-30' });
  assert.equal(current.revenueCents, 1000);
  assert.equal(current.cogsCents, 600);
  assert.equal(current.netProfitCents, 400);
  assert.equal(current.unknownCostCount, 0);
  assert.equal(h.ledger.summary(PERIOD).unknownCostCount, 1);
  assert.ok(h.ledger.validateSnapshot(h.ledger.exportData()), 'Backup supports verified opening value');
});

test('opening cost verification requires unknown positive stock, valid evidence and admin access', () => {
  const h = harness({ collections: { products: { unknown: { name: 'უცნობი ღირებულება', code: 'UNKNOWN', price: 5, stock: 2 } } } });
  const known = createProduct(h, { code: 'KNOWN', stock: 1, cost: 2 });
  const empty = createProduct(h, { code: 'EMPTY', stock: 0, cost: null });
  const input = { productId: 'unknown', unitCost: 2, reason: 'გადამოწმდა', date: '2026-12-30' };
  for (const bad of [{ productId: known }, { productId: empty }, { unitCost: -1 }, { reason: '' }, { date: '2026-12-29' }, { date: '2027-01-01' }]) {
    rejectWithoutMutation(h, () => h.ledger.setOpeningCost({ ...input, ...bad }, ACTOR), 'Invalid opening verification rejected');
  }
  rejectWithoutMutation(h, () => h.ledger.setOpeningCost(input, { ...ACTOR, role: 'operator' }), 'Operator cannot verify opening value');
  h.ledger.closeDay({ date: '2026-12-30', openingCash: 0, actualCash: 0, note: 'დღე დახურულია' }, ACTOR);
  rejectWithoutMutation(h, () => h.ledger.setOpeningCost(input, ACTOR), 'Closed day cannot receive an opening valuation');
});

test('mistaken expense reversal cancels the balance and reverses paid methods without deleting history', () => {
  const h = harness();
  const expense = h.ledger.expense({ category: 'სხვა', amount: 100, paidAmount: 30, date: '2026-12-15', paymentMethod: 'CASH', note: 'არასწორად აღრიცხული ხარჯი' }, ACTOR);
  h.ledger.settle({ kind: 'expense', id: expense.id, amount: 20, paymentMethod: 'TBC', date: '2026-12-20' }, ACTOR);
  assert.equal(h.ledger.summary(PERIOD).payableCents, 5000);
  const input = { expenseId: expense.id, reason: 'ოპერაცია შეცდომით ჩაიწერა და უქმდება', date: '2026-12-21', idempotencyKey: 'void-mistaken-expense' };
  const reversed = h.ledger.voidExpense(input, ACTOR);
  const original = h.store.get('ledger_expenses', expense.id);
  assert.equal(original.totalCents, 10000, 'Original expense amount is retained');
  assert.equal(original.paidCents, 5000, 'Original paid amount is retained');
  assert.equal(original.status, 'reversed');
  assert.equal(h.ledger.operations(PERIOD).filter(o => o.type === 'expense_reversal').length, 1);
  let s = h.ledger.summary(PERIOD);
  assert.equal(s.expenseCents, 0);
  assert.equal(s.netProfitCents, 0);
  assert.equal(s.payableCents, 0);
  assert.equal(s.cashInCents, 5000);
  assert.equal(s.cashOutCents, 5000);
  const refunds = h.store.list('ledger_payments').map(r => r.data).filter(p => p.direction === 'in');
  const methods = Object.fromEntries(['CASH', 'TBC'].map(method => [method, refunds.filter(p => p.paymentMethod === method).reduce((sum, p) => sum + p.amountCents, 0)]));
  assert.deepEqual(methods, { CASH: 3000, TBC: 2000 });
  assert.equal(h.ledger.summary({ from: '2026-12-15', to: '2026-12-15' }).expenseCents, 10000);
  assert.equal(h.ledger.summary({ from: '2026-12-21', to: '2026-12-21' }).expenseCents, -10000, 'Reversal belongs to its own effective date');
  const bytes = h.bytes();
  assert.equal(idOf(h.ledger.voidExpense(input, ACTOR)), idOf(reversed));
  assert.equal(h.bytes(), bytes, 'Retry does not produce a second refund');
  rejectWithoutMutation(h, () => h.ledger.voidExpense({ ...input, idempotencyKey: 'different-void' }, ACTOR), 'Second reversal rejected');
  rejectWithoutMutation(h, () => h.ledger.settle({ kind: 'expense', id: expense.id, amount: 1, paymentMethod: 'CASH', date: '2026-12-22' }, ACTOR), 'Cancelled expense cannot be settled');
  const backup = h.ledger.exportData();
  assert.ok(h.ledger.validateSnapshot(backup), 'Reversal and refund references are valid in backup');
  h.ledger.restoreData(backup, ACTOR);
  s = h.reload().ledger.summary(PERIOD);
  assert.equal(s.netProfitCents, 0);
  assert.equal(s.payableCents, 0);
  assert.equal(s.cashInCents, 5000);
});

test('expense reversal respects payment chronology, closed days and unpaid balances', () => {
  const h = harness();
  const e = h.ledger.expense({ category: 'სხვა', amount: 100, paidAmount: 0, date: '2026-12-15', paymentMethod: 'CASH' }, ACTOR);
  h.ledger.settle({ kind: 'expense', id: e.id, amount: 20, paymentMethod: 'TBC', date: '2026-12-20' }, ACTOR);
  const input = { expenseId: e.id, reason: 'არასწორი ჩანაწერი', date: '2026-12-21' };
  rejectWithoutMutation(h, () => h.ledger.voidExpense({ ...input, date: '2026-12-19' }, ACTOR), 'Cannot reverse before the latest payment');
  rejectWithoutMutation(h, () => h.ledger.voidExpense({ ...input, reason: '' }, ACTOR), 'Reversal explanation is required');
  rejectWithoutMutation(h, () => h.ledger.voidExpense(input, { ...ACTOR, role: 'operator' }), 'Operator cannot reverse expense');
  h.ledger.closeDay({ date: '2026-12-20', openingCash: 0, actualCash: 0, note: 'შემოწმებულია' }, ACTOR);
  rejectWithoutMutation(h, () => h.ledger.voidExpense({ ...input, date: '2026-12-20' }, ACTOR), 'Closed day cannot receive reversal');
  const unpaid = h.ledger.expense({ category: 'სხვა', amount: 50, paidAmount: 0, date: '2026-12-21', paymentMethod: 'CASH' }, ACTOR);
  h.ledger.voidExpense({ expenseId: unpaid.id, reason: 'გადაუხდელი არასწორი ხარჯი', date: '2026-12-22' }, ACTOR);
  const s = h.ledger.summary(PERIOD);
  assert.equal(s.payableCents, 8000, 'Only the first valid expense remains payable');
  assert.equal(s.expenseCents, 10000);
  assert.equal(s.cashInCents, 0, 'Never refund money that was not recorded as paid');
});

let failed = 0;
for (const { name, fn } of tests) {
  try { await fn(); console.log(`PASS  ${name}`); }
  catch (error) { failed++; console.error(`FAIL  ${name}\n${error.stack || error}`); }
}
console.log(`\n${tests.length - failed}/${tests.length} admin ledger invariant checks passed.`);
if (failed) process.exitCode = 1;
