/* Fit Manager admin ledger. Browser demo only; money is stored as integer tetri.
 * Inventory uses a perpetual moving weighted average. Posted documents are
 * immutable; corrections are separate return/adjustment/payment documents.
 */
(function () {
  'use strict';
  const Store = window.FMStore;
  if (!Store || !Store.transaction) throw new Error('Fit Manager store is required');
  const TZ = 'Asia/Tbilisi';
  const MAX = 1000000000000;
  const METHODS = ['CASH', 'TBC', 'BOG', 'TRANSFER', 'FLITT'];
  const allocate = (total, part, whole, floor = false) => Number((BigInt(total) * BigInt(part) + (floor ? 0n : BigInt(Math.floor(whole / 2)))) / BigInt(whole));
  const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])])) : value;
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const list = (name, tx = Store) => tx.list(name).map(r => ({ ...r.data, id: r.id }));
  const fail = message => { throw new Error(message); };
  const safe = (n, label = 'თანხა') => Number.isSafeInteger(n) && Math.abs(n) <= MAX ? n : fail(`${label}: დაუშვებელი მნიშვნელობა`);
  function cents(value, label = 'თანხა', allowNegative = false) {
    if (!['number', 'string'].includes(typeof value) || (typeof value === 'string' && value.trim() === '') || !Number.isFinite(Number(value))) fail(`${label} მიუთითეთ რიცხვით`);
    const n = Number(value);
    if ((!allowNegative && n < 0) || Math.abs(n * 100 - Math.round(n * 100)) > 0.000001) fail(`${label}: გამოიყენეთ მაქსიმუმ 2 ათწილადი`);
    return safe(Math.round(n * 100), label);
  }
  function quantity(value, signed = false, zero = false) {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || Math.abs(n) > 100000000 || (!signed && n < 0) || (!zero && n === 0)) fail('რაოდენობა უნდა იყოს მთელი დადებითი რიცხვი');
    return n;
  }
  const text = (value, max = 1000) => String(value == null ? '' : value).trim().slice(0, max);
  const required = (value, label, max = 200) => text(value, max) || fail(`${label} სავალდებულოა`);
  function dateKey(value = new Date()) {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const d = new Date(value + 'T12:00:00+04:00');
      if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) fail('თარიღი არასწორია');
      return value;
    }
    const d = new Date(value);
    if (!Number.isFinite(d.getTime())) fail('თარიღი არასწორია');
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
    return ['year', 'month', 'day'].map(k => parts.find(p => p.type === k).value).join('-');
  }
  const now = () => new Date().toISOString();
  function effectiveDate(value) { const d = dateKey(value || new Date()); if (d > dateKey()) fail('მომავალი თარიღით ოპერაცია ვერ ჩაიწერება'); return d; }
  function method(value) { const m = value || 'CASH'; if (!METHODS.includes(m)) fail('გადახდის მეთოდი არასწორია'); return m; }
  function actorData(actor) {
    if (!actor || !actor.id || !['admin', 'operator'].includes(actor.role)) fail('მოქმედებისთვის მომხმარებელი აუცილებელია');
    return { actorUserId: String(actor.id), actorName: text(`${actor.firstName || ''} ${actor.lastName || ''}`) || actor.username || 'მომხმარებელი', actorUsername: actor.username || '', actorRole: actor.role };
  }
  function admin(actor) { if (!actor || actor.role !== 'admin') fail('ეს მოქმედება მხოლოდ ადმინისტრატორს შეუძლია'); }
  function posted(tx, date) { if (tx.get('ledger_closings', date)) fail('ეს დღე დახურულია. გამოიყენეთ მიმდინარე ღია თარიღი.'); }
  function chronological(tx, productId, date) {
    const latest = list('ledger_movements', tx).filter(m => m.productId === productId && !(m.type === 'opening' && m.quantity === 0)).reduce((x, m) => m.date > x ? m.date : x, '');
    if (latest && date < latest) fail('მარაგის ოპერაციის თარიღი ბოლო მოძრაობაზე ადრე ვერ იქნება');
  }
  function audit(tx, action, entityId, description, actor, before, after) {
    const row = { action, entityId, description, ...actorData(actor), createdAt: now(), date: dateKey(), before: before || null, after: after || null };
    const id = tx.add('ledger_audit', row);
    tx.set('activity_logs', id, { ...row, type: action, actorFullName: row.actorName, createdByRole: row.actorRole });
  }
  function operation(input, actor, kind, work) {
    initialize();
    actorData(actor);
    const date = effectiveDate(input.date);
    const key = text(input.idempotencyKey, 160);
    const signature = JSON.stringify(stable({ input, actorUserId: actor.id }));
    return Store.transaction(tx => {
      if (key) {
        const previous = tx.get('ledger_idempotency', key);
        if (previous) {
          if (previous.kind !== kind || (previous.signature && previous.signature !== signature)) fail('ოპერაციის გასაღები უკვე გამოყენებულია სხვა მონაცემებით');
          return previous.result;
        }
      }
      posted(tx, date);
      const result = work(tx, { date, createdAt: now(), ...actorData(actor) });
      if (key) tx.set('ledger_idempotency', key, { kind, result, signature, createdAt: now() });
      return result;
    });
  }
  function product(tx, id, allowArchived = false) {
    const p = tx.get('products', id);
    if (!p || (p.archived && !allowArchived)) fail('პროდუქტი ვერ მოიძებნა ან არქივშია');
    if (!Number.isSafeInteger(Number(p.stock)) || Number(p.stock) < 0) fail('პროდუქტის ნაშთი არასწორია');
    return { ...p, id, stock: Number(p.stock), costCents: Number.isSafeInteger(p.costCents) ? p.costCents : null, inventoryValueCents: Number.isSafeInteger(p.inventoryValueCents) ? p.inventoryValueCents : null };
  }
  function saveProduct(tx, p) { const { id, ...data } = p; tx.set('products', id, { ...data, updatedAt: now() }); }
  function movement(tx, p, quantityDelta, valueDeltaCents, type, docId, meta, note) {
    tx.add('ledger_movements', { ...meta, productId: p.id, productName: p.name, productCode: p.code, quantity: quantityDelta, valueCents: valueDeltaCents, unitCostCents: valueDeltaCents === null || quantityDelta === 0 ? p.costCents : Math.round(valueDeltaCents / quantityDelta), balance: p.stock, balanceValueCents: p.inventoryValueCents, costCents: p.costCents, type, documentId: docId, reference: docId, reason: note || '', note: note || '' });
  }
  function addStock(p, qty, value) {
    const oldStock = p.stock;
    p.stock = quantity(p.stock + qty, false, true);
    p.inventoryValueCents = oldStock === 0 ? value : p.inventoryValueCents === null || value === null ? null : safe(p.inventoryValueCents + value);
    p.costCents = p.stock === 0 ? p.costCents : p.inventoryValueCents === null ? null : Math.round(p.inventoryValueCents / p.stock);
  }
  function removeStock(p, qty) {
    if (qty > p.stock) fail(`${p.name}: მარაგი არასაკმარისია`);
    const value = p.inventoryValueCents === null ? null : qty === p.stock ? p.inventoryValueCents : allocate(p.inventoryValueCents, qty, p.stock);
    p.stock -= qty;
    p.inventoryValueCents = p.stock === 0 ? 0 : value === null ? null : p.inventoryValueCents - value;
    p.costCents = p.stock === 0 ? p.costCents : p.inventoryValueCents === null ? null : Math.round(p.inventoryValueCents / p.stock);
    return value;
  }
  function payment(tx, doc, kind, amount, direction, paymentMethod, meta) {
    if (!amount) return null;
    const row = { ...meta, kind, documentId: doc.id, amountCents: amount, direction, paymentMethod, description: kind === 'sale' ? 'გაყიდვის გადახდა' : kind === 'purchase' ? 'შესყიდვის გადახდა' : kind === 'refund' ? 'თანხის დაბრუნება' : kind === 'expense_refund' ? 'გაუქმებული ხარჯის თანხის დაბრუნება' : 'ხარჯის გადახდა' };
    const id = tx.add('ledger_payments', row); return { ...row, id };
  }
  function uniqueItems(items) {
    if (!Array.isArray(items) || !items.length || items.length > 300) fail('დაამატეთ პროდუქტები');
    const seen = new Set();
    return items.map(item => { const id = required(item.productId, 'პროდუქტი'); if (seen.has(id)) fail('პროდუქტი სიაში მეორდება'); seen.add(id); return { ...item, productId: id, quantity: quantity(item.quantity) }; });
  }
  function initialize() {
    if (Store.get('ledger_meta', 'schema')?.version === 2) return;
    Store.transaction(tx => {
      if (tx.get('ledger_meta', 'schema')?.version === 2) return;
      const timestamp = now();
      list('products', tx).forEach(p => {
        const stock = quantity(p.stock || 0, false, true);
        const known = Number.isSafeInteger(p.costCents) && p.costCents >= 0;
        const inventoryValueCents = stock === 0 ? 0 : Number.isSafeInteger(p.inventoryValueCents) ? p.inventoryValueCents : known ? safe(p.costCents * stock) : null;
        const next = { ...p, stock, costCents: known ? p.costCents : null, inventoryValueCents, lastPurchaseCostCents: Number.isSafeInteger(p.lastPurchaseCostCents) ? p.lastPurchaseCostCents : known ? p.costCents : null, minStock: Number.isSafeInteger(p.minStock) ? p.minStock : 5, category: p.category || 'სხვა', archived: Boolean(p.archived) };
        const { id: originalId, ...migrated } = next;
        tx.set('products', originalId, { ...migrated, updatedAt: p.updatedAt || timestamp, ledgerMigratedAt: timestamp });
        if (!list('ledger_movements', tx).some(m => m.productId === p.id)) {
          movement(tx, next, stock, inventoryValueCents, 'opening', 'migration-v2', { date: dateKey(timestamp), createdAt: timestamp, actorName: 'სისტემა', actorUserId: 'system', actorRole: 'system' }, 'არსებული ნაშთი გადმოტანის მომენტში. ძველი თვითღირებულება არ არის აღდგენილი ვარაუდით.');
        }
      });
      tx.set('ledger_meta', 'schema', { version: 2, migratedAt: timestamp, costingMethod: 'moving-weighted-average', timezone: TZ });
    });
  }
  function products() { initialize(); return list('products').sort((a, b) => a.name.localeCompare(b.name, 'ka')); }
  function createProduct(input, actor) {
    admin(actor); initialize();
    const code = required(input.code, 'კოდი', 80), name = required(input.name, 'სახელი');
    const price = cents(input.price, 'გასაყიდი ფასი');
    const stock = quantity(input.stock == null || input.stock === '' ? 0 : input.stock, false, true);
    const cost = input.cost === null || input.cost === '' || input.cost === undefined ? null : cents(input.cost, 'ასაღები ფასი');
    return operation(input, actor, 'create_product', (tx, meta) => {
      if (list('products', tx).some(p => String(p.code).toLowerCase() === code.toLowerCase())) fail('ეს კოდი უკვე არსებობს');
      const p = { id: Store.genId(), code, name, price: price / 100, stock, costCents: cost, inventoryValueCents: stock === 0 ? 0 : cost === null ? null : safe(stock * cost), lastPurchaseCostCents: cost, minStock: quantity(input.minStock == null || input.minStock === '' ? 5 : input.minStock, false, true), category: text(input.category, 100) || 'სხვა', archived: false, createdAt: meta.createdAt, updatedAt: meta.createdAt };
      saveProduct(tx, p);
      movement(tx, p, stock, p.inventoryValueCents, 'opening', p.id, meta, 'საწყისი ნაშთი');
      audit(tx, 'product_create', p.id, `პროდუქტი დაემატა: ${name}`, actor, null, p);
      return p;
    });
  }
  function updateProduct(id, patch, actor) {
    admin(actor); initialize();
    return operation(patch, actor, 'update_product', (tx, meta) => {
      const old = tx.get('products', id); if (!old) fail('პროდუქტი ვერ მოიძებნა');
      const p = { ...old, id };
      if (Object.prototype.hasOwnProperty.call(patch, 'stock') && Number(patch.stock) !== p.stock) fail('ნაშთის ცვლილებისთვის გამოიყენეთ ინვენტარიზაცია');
      if (patch.name !== undefined) p.name = required(patch.name, 'სახელი');
      if (patch.code !== undefined) { p.code = required(patch.code, 'კოდი', 80); if (list('products', tx).some(x => x.id !== id && String(x.code).toLowerCase() === p.code.toLowerCase())) fail('ეს კოდი უკვე არსებობს'); }
      if (patch.price !== undefined) p.price = cents(patch.price, 'გასაყიდი ფასი') / 100;
      if (patch.minStock !== undefined) p.minStock = quantity(patch.minStock, false, true);
      if (patch.category !== undefined) p.category = text(patch.category, 100) || 'სხვა';
      if (patch.archived !== undefined) { if (patch.archived && p.stock > 0) fail('დადებითი ნაშთის მქონე პროდუქტი არქივში ვერ გადავა'); p.archived = Boolean(patch.archived); }
      if (patch.cost !== undefined && patch.cost !== '' && patch.cost !== null) {
        const cost = cents(patch.cost, 'ასაღები ფასი');
        if (p.stock > 0 && p.costCents !== cost) fail('არსებული მარაგის თვითღირებულება შესყიდვის ან ინვენტარიზაციის ჩანაწერით იცვლება');
        if (p.stock === 0) { p.costCents = cost; p.lastPurchaseCostCents = cost; }
      }
      saveProduct(tx, p);
      audit(tx, 'product_update', id, `პროდუქტი განახლდა: ${p.name}`, actor, old, p);
      if (p.price !== old.price) tx.add('ledger_price_history', { ...meta, productId: id, beforeCents: cents(old.price), afterCents: cents(p.price) });
      return p;
    });
  }
  function purchase(input, actor) {
    admin(actor); const items = uniqueItems(input.items);
    return operation(input, actor, 'purchase', (tx, meta) => {
      const id = Store.genId(); let total = 0;
      const lines = items.map(item => {
        const p = product(tx, item.productId); chronological(tx, p.id, meta.date);
        const cost = cents(item.unitCost, 'ასაღები ფასი'), value = safe(item.quantity * cost); total = safe(total + value);
        addStock(p, item.quantity, value); p.lastPurchaseCostCents = cost; saveProduct(tx, p);
        movement(tx, p, item.quantity, value, 'purchase', id, meta, input.note);
        return { productId: p.id, productName: p.name, productCode: p.code, quantity: item.quantity, unitCostCents: cost, totalCents: value };
      });
      const paid = input.paidAmount == null || input.paidAmount === '' ? total : cents(input.paidAmount, 'გადახდილი თანხა'); if (paid > total) fail('გადახდილი თანხა ჯამზე მეტია');
      const doc = { id, ...meta, items: lines, totalCents: total, paidCents: paid, supplier: required(input.supplier, 'მომწოდებელი'), reference: text(input.reference, 100), note: text(input.note), paymentMethod: method(input.paymentMethod), status: 'posted' };
      tx.set('ledger_purchases', id, doc); payment(tx, doc, 'purchase', paid, 'out', doc.paymentMethod, meta);
      audit(tx, 'purchase', id, `შესყიდვა: ${doc.supplier}`, actor, null, { totalCents: total, items: lines });
      return doc;
    });
  }
  function sell(input, actor) {
    const items = uniqueItems(input.items);
    return operation(input, actor, 'sale', (tx, meta) => {
      const id = Store.genId(); let subtotal = 0;
      const lines = items.map(item => {
        const p = product(tx, item.productId); chronological(tx, p.id, meta.date);
        const unitPrice = item.unitPrice === undefined ? cents(p.price) : cents(item.unitPrice, 'გასაყიდი ფასი');
        if (actor.role !== 'admin' && unitPrice !== cents(p.price)) fail('გასაყიდი ფასის შეცვლა მხოლოდ ადმინისტრატორს შეუძლია');
        const amount = safe(unitPrice * item.quantity); subtotal = safe(subtotal + amount);
        const cost = removeStock(p, item.quantity); saveProduct(tx, p);
        movement(tx, p, -item.quantity, cost === null ? null : -cost, 'sale', id, meta, input.note);
        return { productId: p.id, productName: p.name, productCode: p.code, quantity: item.quantity, unitPriceCents: unitPrice, grossCents: amount, cogsCents: cost, unitCostCents: cost === null ? null : Math.round(cost / item.quantity), returnedQuantity: 0, refundedCents: 0, returnedCogsCents: 0 };
      });
      const discount = input.discount == null || input.discount === '' ? 0 : cents(input.discount, 'ფასდაკლება'); if (discount > subtotal) fail('ფასდაკლება ჯამზე მეტია');
      if (discount > 0 && actor.role !== 'admin') fail('ფასდაკლება მხოლოდ ადმინისტრატორს შეუძლია');
      const allocations = lines.map((line, index) => ({ index, discount: subtotal ? allocate(discount, line.grossCents, subtotal, true) : 0, remainder: subtotal ? Number(BigInt(discount) * BigInt(line.grossCents) % BigInt(subtotal)) : 0 }));
      let remainder = discount - allocations.reduce((sum, a) => sum + a.discount, 0);
      // Largest remainders preserve every tetri without assigning a discount to
      // a free line or allowing any line's net price to become negative.
      [...allocations].sort((a, b) => b.remainder - a.remainder || a.index - b.index).forEach(a => { if (remainder > 0) { a.discount++; remainder--; } });
      lines.forEach((line, i) => { line.discountCents = allocations[i].discount; line.totalCents = line.grossCents - line.discountCents; });
      const total = subtotal - discount, paid = input.paidAmount == null || input.paidAmount === '' ? total : cents(input.paidAmount, 'მიღებული თანხა'); if (paid > total) fail('მიღებული თანხა ჯამზე მეტია');
      const memberId = text(input.memberId, 100); const member = memberId ? tx.get('members', memberId) : null;
      if (memberId && !member) fail('წევრი ვერ მოიძებნა');
      if (paid < total && !memberId && !text(input.customerName)) fail('დავალიანებისთვის მიუთითეთ წევრი ან მყიდველი');
      const doc = { id, ...meta, items: lines, subtotalCents: subtotal, discountCents: discount, totalCents: total, paidCents: paid, returnedCents: 0, refundedCents: 0, memberId: memberId || null, customerName: member ? `${member.firstName} ${member.lastName}` : text(input.customerName) || 'საცალო მომხმარებელი', paymentMethod: method(input.paymentMethod), note: text(input.note), status: 'posted', cogsCents: lines.some(l => l.cogsCents === null) ? null : lines.reduce((sum, l) => sum + l.cogsCents, 0) };
      tx.set('ledger_sales', id, doc); payment(tx, doc, 'sale', paid, 'in', doc.paymentMethod, meta);
      lines.forEach((line, i) => tx.set('transactions', `${id}_${i}`, { ...meta, actorFullName: meta.actorName, type: 'product_sale', category: 'product', amount: line.totalCents / 100, unitPrice: line.unitPriceCents / 100, quantity: line.quantity, productId: line.productId, productCode: line.productCode, productName: line.productName, paymentMethod: doc.paymentMethod, saleBatchId: id, ledgerSaleId: id, cogsCents: line.cogsCents, unitCostCents: line.unitCostCents, description: `პროდუქტის გაყიდვა: ${line.productName}`, note: doc.note, effectiveDate: meta.date }));
      audit(tx, 'sale', id, 'გაყიდვა დაფიქსირდა', actor, null, { totalCents: total, items: lines });
      return doc;
    });
  }
  function returnSale(input, actor) {
    admin(actor); const requested = uniqueItems(input.items); const reason = required(input.reason, 'დაბრუნების მიზეზი');
    return operation(input, actor, 'return', (tx, meta) => {
      const sale = tx.get('ledger_sales', input.saleId); if (!sale) fail('გაყიდვა ვერ მოიძებნა. ძველი გაყიდვისთვის დაბრუნება ავტომატურად მიუწვდომელია.');
      if (meta.date < sale.date) fail('დაბრუნების თარიღი გაყიდვაზე ადრე ვერ იქნება');
      const id = Store.genId(); let total = 0, totalCost = 0, unknown = false;
      const lines = requested.map(item => {
        const original = sale.items.find(l => l.productId === item.productId); if (!original) fail('პროდუქტი ამ გაყიდვაში არ არის');
        const already = original.returnedQuantity || 0;
        if (item.quantity > original.quantity - already) fail('დაბრუნების რაოდენობა დარჩენილ გაყიდულ რაოდენობაზე მეტია');
        const p = product(tx, item.productId, true); p.archived = false; chronological(tx, p.id, meta.date);
        const cumulative = already + item.quantity;
        const refund = allocate(original.totalCents, cumulative, original.quantity) - (original.refundedCents || 0);
        const cost = original.cogsCents === null ? null : allocate(original.cogsCents, cumulative, original.quantity) - (original.returnedCogsCents || 0);
        original.returnedQuantity = cumulative; original.refundedCents = (original.refundedCents || 0) + refund; original.returnedCogsCents = cost === null ? null : (original.returnedCogsCents || 0) + cost;
        addStock(p, item.quantity, cost); saveProduct(tx, p); movement(tx, p, item.quantity, cost, 'return', id, meta, reason);
        total += refund; if (cost === null) unknown = true; else totalCost += cost;
        return { productId: p.id, productName: p.name, productCode: p.code, quantity: item.quantity, totalCents: refund, cogsCents: cost };
      });
      const oldOutstanding = Math.max(0, sale.totalCents - (sale.returnedCents || 0) - sale.paidCents + (sale.refundedCents || 0));
      const refundCash = Math.max(0, total - oldOutstanding);
      sale.returnedCents = (sale.returnedCents || 0) + total; sale.refundedCents = (sale.refundedCents || 0) + refundCash;
      const doc = { id, ...meta, saleId: sale.id || input.saleId, items: lines, totalCents: total, refundCents: refundCash, cogsCents: unknown ? null : totalCost, reason, description: reason, paymentMethod: method(input.paymentMethod || sale.paymentMethod), status: 'posted' };
      tx.set('ledger_sales', input.saleId, sale); tx.set('ledger_returns', id, doc); payment(tx, doc, 'refund', refundCash, 'out', doc.paymentMethod, meta);
      audit(tx, 'return', id, `დაბრუნება: ${reason}`, actor, null, doc);
      return doc;
    });
  }
  function adjustStock(input, actor) {
    admin(actor); const qty = quantity(input.quantity, true); const reason = required(input.reason, 'კორექტირების მიზეზი');
    return operation(input, actor, 'adjustment', (tx, meta) => {
      const p = product(tx, input.productId); chronological(tx, p.id, meta.date); const before = clone(p); const id = Store.genId(); let value;
      if (qty > 0) { const cost = cents(input.unitCost, 'დამატებული მარაგის თვითღირებულება'); value = safe(qty * cost); addStock(p, qty, value); }
      else { const removed = removeStock(p, -qty); value = removed === null ? null : -removed; }
      saveProduct(tx, p); movement(tx, p, qty, value, 'adjustment', id, meta, reason);
      const row = { id, ...meta, productId: p.id, productName: p.name, quantity: qty, valueCents: value, reason, beforeStock: before.stock, afterStock: p.stock, totalCents: value, status: 'posted' };
      tx.set('ledger_adjustments', id, row); audit(tx, 'adjustment', id, `ნაშთი გასწორდა: ${p.name}`, actor, before, p); return row;
    });
  }
  function setOpeningCost(input, actor) {
    admin(actor); const reason = required(input.reason, 'შეფასების საფუძველი');
    const cost = cents(input.unitCost, 'დადასტურებული თვითღირებულება');
    return operation(input, actor, 'opening_valuation', (tx, meta) => {
      const p = product(tx, input.productId); chronological(tx, p.id, meta.date);
      if (p.stock <= 0) fail('დადასტურებისთვის პროდუქტის ნაშთი ნულზე მეტი უნდა იყოს');
      if (p.costCents !== null && p.inventoryValueCents !== null) fail('ამ მარაგის თვითღირებულება უკვე ცნობილია');
      const before = clone(p), id = Store.genId(), value = safe(p.stock * cost);
      p.costCents = cost; p.inventoryValueCents = value; p.costVerifiedAt = meta.createdAt;
      p.costVerifiedDate = meta.date; p.costVerificationReason = reason;
      saveProduct(tx, p);
      movement(tx, p, 0, value, 'opening_valuation', id, meta, reason);
      const row = { id, ...meta, productId: p.id, productName: p.name, productCode: p.code, quantity: 0, stock: p.stock, unitCostCents: cost, inventoryValueCents: value, totalCents: value, previousCostCents: before.costCents, previousInventoryValueCents: before.inventoryValueCents, reason, status: 'posted' };
      tx.set('ledger_valuations', id, row);
      audit(tx, 'opening_valuation', id, `უცნობი ნაშთის ღირებულება დადასტურდა: ${p.name}`, actor, { stock: before.stock, costCents: before.costCents, inventoryValueCents: before.inventoryValueCents }, { stock: p.stock, costCents: cost, inventoryValueCents: value, reason });
      return row;
    });
  }
  function expense(input, actor) {
    admin(actor); const amount = cents(input.amount, 'ხარჯი'); if (!amount) fail('ხარჯი უნდა იყოს ნულზე მეტი');
    return operation(input, actor, 'expense', (tx, meta) => {
      const paid = input.paidAmount == null || input.paidAmount === '' ? amount : cents(input.paidAmount, 'გადახდილი თანხა'); if (paid > amount) fail('გადახდილი თანხა ხარჯზე მეტია');
      const row = { id: Store.genId(), ...meta, category: required(input.category, 'ხარჯის კატეგორია'), totalCents: amount, paidCents: paid, note: text(input.note), reference: text(input.reference, 100), paymentMethod: method(input.paymentMethod), status: 'posted' };
      tx.set('ledger_expenses', row.id, row); payment(tx, row, 'expense', paid, 'out', row.paymentMethod, meta); audit(tx, 'expense', row.id, `ხარჯი: ${row.category}`, actor, null, row); return row;
    });
  }
  function voidExpense(input, actor) {
    admin(actor); const reason = required(input.reason, 'გაუქმების მიზეზი');
    return operation(input, actor, 'expense_reversal', (tx, meta) => {
      const original = tx.get('ledger_expenses', input.expenseId);
      if (!original) fail('ხარჯი ვერ მოიძებნა');
      if (original.status === 'reversed' || original.reversalId) fail('ეს ხარჯი უკვე გაუქმებულია');
      if (meta.date < original.date) fail('გაუქმების თარიღი ხარჯზე ადრე ვერ იქნება');
      const payments = list('ledger_payments', tx).filter(p => p.kind === 'expense' && p.documentId === input.expenseId);
      if (payments.some(p => p.date > meta.date)) fail('გაუქმების თარიღი ბოლო გადახდაზე ადრე ვერ იქნება');
      if (payments.reduce((sum, p) => sum + p.amountCents, 0) !== original.paidCents) fail('ხარჯის გადახდების ისტორია არასრულია; ავტომატური გაუქმება შეჩერებულია');
      const byMethod = new Map();
      payments.forEach(p => byMethod.set(p.paymentMethod, (byMethod.get(p.paymentMethod) || 0) + p.amountCents));
      const refundPayments = [...byMethod].map(([paymentMethod, amountCents]) => ({ paymentMethod, amountCents }));
      const id = Store.genId();
      const row = { id, ...meta, expenseId: input.expenseId, category: original.category, totalCents: original.totalCents, refundCents: original.paidCents, refundPayments, paidCents: original.paidCents, paymentMethod: refundPayments.length > 1 ? 'MIXED' : refundPayments[0]?.paymentMethod || original.paymentMethod, reason, reference: original.reference || '', note: reason, status: 'posted' };
      tx.set('ledger_expense_reversals', id, row);
      tx.set('ledger_expenses', input.expenseId, { ...original, status: 'reversed', reversalId: id, reversedAt: meta.createdAt, reversedDate: meta.date });
      refundPayments.forEach(p => payment(tx, row, 'expense_refund', p.amountCents, 'in', p.paymentMethod, meta));
      audit(tx, 'expense_reversal', id, `ხარჯი გაუქმდა: ${original.category}`, actor, { expenseId: input.expenseId, totalCents: original.totalCents, paidCents: original.paidCents, status: original.status }, { reversalId: id, totalCents: row.totalCents, refundCents: row.refundCents, refundPayments, reason });
      return row;
    });
  }
  function settle(input, actor) {
    if (!['sale', 'membership'].includes(input.kind)) admin(actor);
    const map = { sale: 'ledger_sales', membership: 'transactions', purchase: 'ledger_purchases', expense: 'ledger_expenses' }; if (!map[input.kind]) fail('დოკუმენტის ტიპი არასწორია');
    const amount = cents(input.amount, 'გადახდა'); if (!amount) fail('გადახდა უნდა იყოს ნულზე მეტი');
    return operation(input, actor, 'payment', (tx, meta) => {
      const doc = tx.get(map[input.kind], input.id); if (!doc) fail('დოკუმენტი ვერ მოიძებნა');
      if (doc.status === 'reversed' || doc.reversalId) fail('გაუქმებულ დოკუმენტზე გადახდა ვერ ჩაიწერება');
      const isMembership = input.kind === 'membership';
      if (isMembership && doc.category !== 'membership' && !String(doc.type || '').startsWith('membership')) fail('ეს ჩანაწერი აბონემენტი არ არის');
      if (meta.date < dateKey(doc.date || doc.effectiveDate || doc.createdAt)) fail('გადახდის თარიღი დოკუმენტზე ადრე ვერ იქნება');
      const total = isMembership ? cents(doc.amount) : doc.totalCents;
      const paid = isMembership ? cents(doc.paidAmount == null ? doc.amount : doc.paidAmount) : doc.paidCents;
      const balance = total - (doc.returnedCents || 0) - paid + (doc.refundedCents || 0);
      if (amount > balance) fail('გადახდა დარჩენილ დავალიანებაზე მეტია');
      if (isMembership) { if (doc.initialPaidAmount == null) doc.initialPaidAmount = paid / 100; doc.paidAmount = (paid + amount) / 100; }
      else doc.paidCents += amount;
      tx.set(map[input.kind], input.id, doc);
      const row = payment(tx, { ...doc, id: input.id }, input.kind, amount, ['sale', 'membership'].includes(input.kind) ? 'in' : 'out', method(input.paymentMethod), meta);
      audit(tx, 'payment', row.id, 'დავალიანების გადახდა', actor, { balanceCents: balance }, { balanceCents: balance - amount }); return row;
    });
  }
  const inRange = (date, filter) => (!filter.from || date >= filter.from) && (!filter.to || date <= filter.to);
  function range(filter = {}) { const f = { ...filter }; if (f.from) f.from = dateKey(f.from); if (f.to) f.to = dateKey(f.to); if (f.from && f.to && f.from > f.to) fail('პერიოდის დასაწყისი დასასრულზე გვიანაა'); return f; }
  function legacyRows(tx = Store) {
    return list('transactions', tx).filter(t => !t.ledgerSaleId).map(t => {
      const membership = t.category === 'membership' || String(t.type).startsWith('membership');
      const productSale = t.type === 'product_sale' || t.category === 'product';
      if (!membership && !productSale) return null;
      const amount = cents(t.amount || 0, 'თანხა', true);
      const paid = t.paidAmount == null ? amount : cents(t.paidAmount);
      const cost = productSale ? Number.isSafeInteger(t.cogsCents) ? t.cogsCents : null : 0;
      return { ...t, id: t.id, type: membership ? 'membership' : 'sale', legacy: true, sourceCollection: 'transactions', date: dateKey(t.date || t.effectiveDate || t.createdAt), createdAt: t.createdAt, amountCents: amount, totalCents: amount, cogsCents: cost, paidCents: paid, balanceCents: Math.max(0, amount - paid), actorName: t.actorName || t.actorFullName || t.createdByFullName || '—', actorUserId: t.actorUserId || '', description: t.description || (membership ? `${t.memberName || ''} · ${t.subscriptionName || 'აბონემენტი'}` : t.productName || 'გაყიდვა'), reference: t.reference || '', items: productSale ? [{ productId: t.productId, productName: t.productName, productCode: t.productCode, quantity: t.quantity || 1, totalCents: amount, cogsCents: cost }] : [] };
    }).filter(Boolean);
  }
  function operations(filter = {}) {
    initialize(); filter = range(filter);
    let rows = legacyRows();
    const sources = [
      ['ledger_sales', 'sale'], ['ledger_purchases', 'purchase'], ['ledger_expenses', 'expense'], ['ledger_returns', 'return'], ['ledger_adjustments', 'adjustment'], ['ledger_valuations', 'opening_valuation'], ['ledger_expense_reversals', 'expense_reversal'], ['ledger_payments', 'payment'], ['ledger_closings', 'closing']
    ];
    sources.forEach(([collection, type]) => list(collection).forEach(d => {
      const amount = type === 'payment' ? d.amountCents : type === 'adjustment' ? d.valueCents : type === 'closing' ? d.actualCashCents : d.totalCents;
      const descriptions = { sale: d.customerName || 'პროდუქტების გაყიდვა', purchase: d.supplier || 'მარაგის შესყიდვა', expense: d.category, return: d.reason || 'დაბრუნება', adjustment: `${d.productName || ''} · ${d.reason || 'ინვენტარიზაცია'}`, payment: d.description || 'გადახდა', opening_valuation: `${d.productName || ''} · ნაშთის ღირებულების დადასტურება`, expense_reversal: `${d.category || 'ხარჯი'} · გაუქმება`, closing: 'დღის დახურვა' };
      rows.push({ ...d, type, sourceCollection: collection, date: d.date || dateKey(d.createdAt), amountCents: amount, cogsCents: d.cogsCents == null ? null : d.cogsCents, paidCents: d.paidCents || 0, balanceCents: ['sale', 'purchase', 'expense'].includes(type) && d.status !== 'reversed' ? Math.max(0, d.totalCents - (d.returnedCents || 0) - d.paidCents + (d.refundedCents || 0)) : 0, actorName: d.actorName || '—', description: descriptions[type], reference: d.reference || '', items: d.items || [] });
    }));
    const query = text(filter.search).toLocaleLowerCase('ka');
    return rows.filter(r => inRange(r.date, filter) && (!filter.type || filter.type === 'all' || r.type === filter.type) && (!query || [r.description, r.actorName, r.reference, r.id, r.note, r.customerName, r.supplier].join(' ').toLocaleLowerCase('ka').includes(query))).sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)) || a.id.localeCompare(b.id));
  }
  function cashRows(tx = Store) {
    const rows = list('ledger_payments', tx).map(p => ({ ...p, date: p.date || dateKey(p.createdAt) }));
    legacyRows(tx).forEach(t => {
      const received = t.initialPaidAmount == null ? t.paidAmount == null ? t.amountCents : cents(t.paidAmount) : cents(t.initialPaidAmount);
      if (received) rows.push({ id: t.id, date: t.date, createdAt: t.createdAt, kind: t.type === 'membership' ? 'membership' : 'legacy_sale', amountCents: received, paymentMethod: t.paymentMethod || 'CASH', direction: received < 0 ? 'out' : 'in' });
    });
    return rows;
  }
  function summary(filter = {}) {
    initialize(); filter = range(filter);
    const selected = operations(filter);
    const revenueRows = selected.filter(r => ['sale', 'membership', 'return'].includes(r.type));
    let productRevenueCents = 0, membershipRevenueCents = 0, cogsCents = 0, unknownCostCount = 0;
    revenueRows.forEach(row => {
      const sign = row.type === 'return' ? -1 : 1;
      if (row.type === 'membership') membershipRevenueCents += row.amountCents;
      else { productRevenueCents += sign * row.amountCents; if (row.cogsCents === null) unknownCostCount++; else cogsCents += sign * row.cogsCents; }
    });
    const expenseCents = selected.filter(r => r.type === 'expense' || r.type === 'expense_reversal').reduce((sum, r) => sum + (r.type === 'expense_reversal' ? -1 : 1) * r.amountCents, 0);
    const adjustments = selected.filter(r => r.type === 'adjustment');
    const unknownAdjustmentCount = adjustments.filter(r => r.amountCents === null).length;
    const inventoryAdjustmentCents = adjustments.reduce((sum, r) => sum + (r.amountCents || 0), 0);
    const revenueCents = productRevenueCents + membershipRevenueCents;
    const currentProducts = products().filter(p => !p.archived);
    const unknownStockCount = currentProducts.filter(p => p.stock > 0 && p.inventoryValueCents === null).length;
    const allOps = operations();
    const receivableCents = allOps.filter(r => r.type === 'sale' || r.type === 'membership').reduce((sum, r) => sum + r.balanceCents, 0);
    const payableCents = allOps.filter(r => r.type === 'purchase' || r.type === 'expense').reduce((sum, r) => sum + r.balanceCents, 0);
    const cash = cashRows().filter(p => inRange(p.date, filter));
    const cashInCents = cash.filter(p => p.direction === 'in').reduce((sum, p) => sum + p.amountCents, 0);
    const cashOutCents = cash.filter(p => p.direction === 'out').reduce((sum, p) => sum + Math.abs(p.amountCents), 0);
    const knownGross = revenueCents - cogsCents;
    return { from: filter.from || null, to: filter.to || null, revenueCents, productRevenueCents, membershipRevenueCents, cogsCents, expenseCents, inventoryAdjustmentCents, grossProfitCents: unknownCostCount ? null : knownGross, netProfitCents: unknownCostCount || unknownAdjustmentCount ? null : knownGross - expenseCents + inventoryAdjustmentCents, knownProfitCents: knownGross - expenseCents + inventoryAdjustmentCents, productProfitCents: unknownCostCount ? null : productRevenueCents - cogsCents, unknownCostCount, unknownAdjustmentCount, unknownStockCount, stockValueCents: currentProducts.reduce((sum, p) => sum + (p.inventoryValueCents || 0), 0), stockUnits: currentProducts.reduce((sum, p) => sum + p.stock, 0), lowStockCount: currentProducts.filter(p => p.stock <= p.minStock).length, receivableCents, payableCents, cashInCents, cashOutCents, cashFlowCents: cashInCents - cashOutCents, cashDrawerCents: cash.filter(p => p.paymentMethod === 'CASH').reduce((sum, p) => sum + (p.direction === 'in' ? p.amountCents : -Math.abs(p.amountCents)), 0), saleCount: revenueRows.filter(r => r.type === 'sale').length, productUnitsSold: revenueRows.filter(r => r.type !== 'membership').reduce((sum, r) => sum + (r.type === 'return' ? -1 : 1) * (r.items || []).reduce((n, l) => n + l.quantity, 0), 0), membershipCount: revenueRows.filter(r => r.type === 'membership').length, purchaseCents: selected.filter(r => r.type === 'purchase').reduce((sum, r) => sum + r.amountCents, 0) };
  }
  function movements(productId) { initialize(); return list('ledger_movements').filter(m => !productId || m.productId === productId).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)); }
  function closeDay(input, actor) {
    admin(actor);
    const opening = cents(input.openingCash == null || input.openingCash === '' ? 0 : input.openingCash, 'საწყისი ნაღდი');
    const actual = cents(input.actualCash, 'ფაქტობრივი ნაღდი');
    return operation(input, actor, 'closing', (tx, meta) => {
      const flows = cashRows(tx).filter(p => p.date === meta.date && p.paymentMethod === 'CASH');
      const cashIn = flows.filter(p => p.direction === 'in').reduce((s, p) => s + p.amountCents, 0);
      const cashOut = flows.filter(p => p.direction === 'out').reduce((s, p) => s + Math.abs(p.amountCents), 0);
      const expected = safe(opening + cashIn - cashOut);
      const row = { id: meta.date, ...meta, openingCashCents: opening, actualCashCents: actual, cashInCents: cashIn, cashOutCents: cashOut, expectedCashCents: expected, differenceCents: actual - expected, note: text(input.note), status: 'closed' };
      if (row.differenceCents !== 0 && !row.note) fail('ნაღდის სხვაობისთვის მიუთითეთ მიზეზი');
      tx.set('ledger_closings', meta.date, row); audit(tx, 'closing', meta.date, 'დღე დაიხურა', actor, null, row); return row;
    });
  }
  function exportData() {
    initialize();
    return { format: 'fitmanager-backup', schemaVersion: 2, exportedAt: now(), timezone: TZ, data: Store.transaction(tx => tx.export()) };
  }
  function validateSnapshot(snapshot) {
    if (!snapshot || snapshot.format !== 'fitmanager-backup' || snapshot.schemaVersion !== 2 || !snapshot.data || !snapshot.data.collections) fail('სარეზერვო ასლის ფორმატი არასწორია');
    const encoded = JSON.stringify(snapshot);
    if (encoded.length > 20000000) fail('სარეზერვო ასლი მეტისმეტად დიდია');
    const plain = value => value && typeof value === 'object' && !Array.isArray(value);
    function inspect(value, depth = 0) {
      if (depth > 35) fail('სარეზერვო ასლის სტრუქტურა არასწორია');
      if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => { if (['__proto__', 'constructor', 'prototype'].includes(k)) fail('სარეზერვო ასლი შეიცავს დაუშვებელ ველს'); inspect(v, depth + 1); });
      if (typeof value === 'number' && !Number.isFinite(value)) fail('არასწორი რიცხვი სარეზერვო ასლში');
    }
    inspect(snapshot);
    const collections = snapshot.data.collections;
    if (!plain(collections)) fail('სარეზერვო ასლში კოლექციები არასწორია');
    Object.entries(collections).forEach(([name, records]) => {
      if (!/^[a-zA-Z0-9_/-]+$/.test(name) || !plain(records)) fail('სარეზერვო ასლში კოლექცია არასწორია');
      Object.entries(records).forEach(([id, record]) => { if (!id || !plain(record)) fail('სარეზერვო ასლში ჩანაწერი არასწორია'); });
    });
    if (!collections.products || !collections.members || !collections.users || !collections.transactions) fail('სარეზერვო ასლში ძირითადი მონაცემები აკლია');
    Object.values(collections.products).forEach(p => {
      required(p.name, 'პროდუქტის სახელი'); required(p.code, 'პროდუქტის კოდი'); quantity(p.stock, false, true); cents(p.price);
      ['costCents', 'inventoryValueCents', 'lastPurchaseCostCents'].forEach(k => { if (p[k] != null && (safe(p[k]) < 0)) fail('არასწორი თვითღირებულება'); });
      if (p.stock === 0 && p.inventoryValueCents != null && p.inventoryValueCents !== 0) fail('ცარიელ მარაგს ღირებულება აქვს');
    });
    ['ledger_sales', 'ledger_purchases', 'ledger_expenses', 'ledger_returns', 'ledger_expense_reversals'].forEach(name => Object.values(collections[name] || {}).forEach(d => {
      dateKey(d.date); if (!d.createdAt || !Number.isFinite(new Date(d.createdAt).getTime())) fail('არასწორი ჩაწერის დრო');
      if (safe(d.totalCents) < 0 || (d.paidCents != null && (safe(d.paidCents) < 0 || d.paidCents > d.totalCents))) fail('არასწორი გადახდის თანხა');
      if (!['ledger_expenses', 'ledger_expense_reversals'].includes(name)) {
        if (!Array.isArray(d.items) || !d.items.length) fail('დოკუმენტს პროდუქტები აკლია');
        d.items.forEach(l => { if (!collections.products[l.productId]) fail('დოკუმენტის პროდუქტი ვერ მოიძებნა'); quantity(l.quantity); if (safe(l.totalCents) < 0) fail('პროდუქტის თანხა არასწორია'); if (l.cogsCents != null && safe(l.cogsCents) < 0) fail('თვითღირებულება არასწორია'); });
        if (d.items.reduce((s, l) => s + l.totalCents, 0) !== d.totalCents) fail('დოკუმენტის ჯამი არ ემთხვევა პროდუქტებს');
      }
    }));
    const productCodes = new Set();
    Object.values(collections.products).forEach(p => { const code = String(p.code).toLowerCase(); if (productCodes.has(code)) fail('სარეზერვო ასლში პროდუქტის კოდი მეორდება'); productCodes.add(code); });
    const sales = collections.ledger_sales || {}, returns = collections.ledger_returns || {};
    Object.entries(sales).forEach(([id, d]) => {
      if (d.id && d.id !== id) fail('გაყიდვის იდენტიფიკატორი არ ემთხვევა');
      const expectedCost = d.items.some(l => l.cogsCents === null) ? null : d.items.reduce((n, l) => n + l.cogsCents, 0);
      if (d.cogsCents !== expectedCost) fail('გაყიდვის თვითღირებულება არ ემთხვევა პროდუქტებს');
      const subtotal = d.items.reduce((n, l) => n + l.grossCents, 0), discount = d.items.reduce((n, l) => n + l.discountCents, 0);
      if (!Number.isSafeInteger(subtotal) || !Number.isSafeInteger(discount) || subtotal !== d.subtotalCents || discount !== d.discountCents || subtotal - discount !== d.totalCents) fail('გაყიდვის ფასდაკლება არასწორია');
      d.items.forEach(l => {
        quantity(l.returnedQuantity || 0, false, true);
        if ((l.returnedQuantity || 0) > l.quantity || (l.refundedCents || 0) > l.totalCents || (l.returnedCogsCents || 0) > (l.cogsCents || 0)) fail('დაბრუნებული რაოდენობა ან თანხა არასწორია');
      });
      const related = Object.values(returns).filter(r => r.saleId === id);
      if (related.reduce((n, r) => n + r.totalCents, 0) !== (d.returnedCents || 0) || related.reduce((n, r) => n + r.refundCents, 0) !== (d.refundedCents || 0)) fail('გაყიდვის დაბრუნებების ჯამი არ ემთხვევა');
    });
    Object.values(returns).forEach(r => {
      const sale = sales[r.saleId]; if (!sale) fail('დაბრუნების საწყისი გაყიდვა ვერ მოიძებნა');
      if (r.date < sale.date || safe(r.refundCents) < 0 || r.refundCents > r.totalCents) fail('დაბრუნების თანხა ან თარიღი არასწორია');
      const cost = r.items.some(l => l.cogsCents === null) ? null : r.items.reduce((n, l) => n + l.cogsCents, 0);
      if (r.cogsCents !== cost) fail('დაბრუნების თვითღირებულება არ ემთხვევა პროდუქტებს');
      r.items.forEach(l => { if (!sale.items.some(original => original.productId === l.productId)) fail('დაბრუნების პროდუქტი საწყის გაყიდვაში არ არის'); });
    });
    Object.values(collections.ledger_valuations || {}).forEach(v => {
      if (!collections.products[v.productId]) fail('შეფასების პროდუქტი ვერ მოიძებნა');
      dateKey(v.date); quantity(v.stock);
      if (safe(v.unitCostCents) < 0 || v.inventoryValueCents !== v.unitCostCents * v.stock || v.totalCents !== v.inventoryValueCents || v.quantity !== 0) fail('მარაგის შეფასების თანხა არასწორია');
      if (v.previousCostCents !== null && v.previousInventoryValueCents !== null) fail('შეფასების საწყისი თვითღირებულება უკვე ცნობილი იყო');
    });
    const expenses = collections.ledger_expenses || {}, reversals = collections.ledger_expense_reversals || {};
    Object.entries(expenses).forEach(([id, e]) => {
      if (e.status === 'reversed' || e.reversalId) {
        const reversal = reversals[e.reversalId];
        if (!reversal || reversal.expenseId !== id) fail('ხარჯის გაუქმების ჩანაწერი ვერ მოიძებნა');
      }
    });
    Object.entries(reversals).forEach(([id, r]) => {
      const e = expenses[r.expenseId];
      if (!e || e.reversalId !== id || e.status !== 'reversed') fail('გაუქმების საწყისი ხარჯი ვერ მოიძებნა');
      if (r.totalCents !== e.totalCents || r.refundCents !== e.paidCents || r.date < e.date || !Array.isArray(r.refundPayments)) fail('ხარჯის გაუქმების თანხა ან თარიღი არასწორია');
      const refunded = r.refundPayments.reduce((sum, p) => { if (!METHODS.includes(p.paymentMethod) || safe(p.amountCents) <= 0) fail('ხარჯის დაბრუნების გადახდა არასწორია'); return sum + p.amountCents; }, 0);
      if (refunded !== r.refundCents) fail('ხარჯის დაბრუნების თანხა არ ემთხვევა');
      const paymentTotal = Object.values(collections.ledger_payments || {}).filter(p => p.kind === 'expense_refund' && p.documentId === id).reduce((sum, p) => sum + p.amountCents, 0);
      if (paymentTotal !== r.refundCents) fail('ხარჯის დაბრუნების გადახდების ჯამი არ ემთხვევა');
    });
    const paymentCollections = { sale: 'ledger_sales', membership: 'transactions', purchase: 'ledger_purchases', expense: 'ledger_expenses', refund: 'ledger_returns', expense_refund: 'ledger_expense_reversals' };
    Object.values(collections.ledger_payments || {}).forEach(p => {
      dateKey(p.date);
      if (safe(p.amountCents) <= 0 || !['in', 'out'].includes(p.direction) || !METHODS.includes(p.paymentMethod)) fail('გადახდის ჩანაწერი არასწორია');
      const collection = paymentCollections[p.kind], doc = collection && (collections[collection] || {})[p.documentId];
      if (!doc) fail('გადახდის საწყისი დოკუმენტი ვერ მოიძებნა');
      if (p.direction !== (['sale', 'membership', 'expense_refund'].includes(p.kind) ? 'in' : 'out')) fail('გადახდის მიმართულება არასწორია');
      if (p.kind === 'membership' && doc.category !== 'membership' && !String(doc.type || '').startsWith('membership')) fail('გადახდის აბონემენტი ვერ მოიძებნა');
      if (p.date < dateKey(doc.date || doc.effectiveDate || doc.createdAt)) fail('გადახდის თარიღი დოკუმენტზე ადრეა');
    });
    Object.values(collections.transactions).forEach(t => {
      if (t.amount != null) cents(t.amount, 'ტრანზაქცია', true); if (t.createdAt) dateKey(t.createdAt);
      if (t.ledgerSaleId && !sales[t.ledgerSaleId]) fail('ტრანზაქციის საწყისი გაყიდვა ვერ მოიძებნა');
    });
    return clone(snapshot.data);
  }
  function restoreData(snapshot, actor) {
    admin(actor); actorData(actor); const restored = validateSnapshot(snapshot);
    const previous = exportData();
    const recoveryKey = 'fitmanager_before_restore_v2';
    try { localStorage.setItem(recoveryKey, JSON.stringify(previous)); }
    catch (_) { fail('მიმდინარე მონაცემების სარეზერვო ასლი ვერ შეინახა. აღდგენა შეჩერებულია.'); }
    return Store.transaction(tx => {
      if (JSON.stringify(tx.export()) !== JSON.stringify(previous.data)) fail('მონაცემები სარეზერვო ასლის შენახვის შემდეგ შეიცვალა. აღდგენა გაიმეორეთ მიმდინარე მონაცემების შემოწმების შემდეგ.');
      tx.replace(restored);
      audit(tx, 'restore', Store.genId(), 'მონაცემები აღდგა სარეზერვო ასლიდან', actor, { exportedAt: previous.exportedAt }, { exportedAt: snapshot.exportedAt });
      return { restored: true, restoredAt: now(), recoveryKey, collections: Object.keys(restored.collections).length };
    });
  }
  window.FMLedger = Object.freeze({ initialize, products, summary, operations, movements, createProduct, updateProduct, purchase, sell, returnSale, adjustStock, setOpeningCost, expense, voidExpense, settle, closeDay, exportData, restoreData, validateSnapshot, dateKey, cents });
})();
