/*
 * Fit Manager — Demo backend.
 *
 * Replaces Firebase/Firestore and the Cloudflare Worker with a database that
 * lives entirely in this browser's localStorage. Every page loads this file
 * first (classic script, before any module), so:
 *   - the Firestore SDK shim (firebase-firestore.js) reads/writes through it
 *   - direct Firestore REST calls (firestore.googleapis.com) are answered here
 *   - Worker endpoints (auth / payments / email) are answered here
 * Nothing leaves the browser.
 */
(function () {
  'use strict';

  const DB_KEY = 'fitmanager_demo_db_v1';
  const PAYMENTS_KEY = 'fitmanager_demo_payments_v1';

  // Base URL of the app (works at "/", "/fitmanagerdemo/", file paths, etc.)
  const scriptSrc = (document.currentScript && document.currentScript.src) || '';
  const APP_BASE = scriptSrc
    ? scriptSrc.replace(/assets\/js\/demo\/store\.js.*$/, '')
    : (location.origin + '/');
  window.FM_BASE = APP_BASE;

  let data = null;
  const listeners = new Set();

  function genId(len = 20) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = crypto.getRandomValues(new Uint8Array(len));
    let out = '';
    for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length];
    return out;
  }

  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function load() {
    let raw;
    try { raw = localStorage.getItem(DB_KEY); }
    catch (e) { throw new Error('ბრაუზერის საცავი მიუწვდომელია — მონაცემები ვერ ჩაიტვირთა'); }
    if (raw !== null) {
      try { data = JSON.parse(raw); } catch (_) { throw new Error('შენახული მონაცემები დაზიანებულია. აღადგინეთ სარეზერვო ასლიდან.'); }
      if (!data || typeof data !== 'object' || !data.collections || typeof data.collections !== 'object' || Array.isArray(data.collections)) {
        throw new Error('შენახული მონაცემების ფორმატი არასწორია. არსებული ჩანაწერები არ შეცვლილა.');
      }
      return;
    }
    data = { version: 1, revision: 0, seededAt: new Date().toISOString(), collections: {} };
    if (typeof window.FMSeed === 'function') data.collections = window.FMSeed({ genId }) || {};
    if (!persist()) throw new Error('დემო მონაცემები ვერ შეინახა — ბრაუზერის საცავი მიუწვდომელია');
  }

  function persist() {
    try { localStorage.setItem(DB_KEY, JSON.stringify(data)); return true; }
    catch (e) { console.error('[demo-db] save failed', e); return false; }
  }

  // One synchronous localStorage write commits every related record together.
  // Refresh before a write and reject intervening changes. localStorage is still
  // a browser demo store, not a database lock or a multi-device backend.
  function transaction(callback) {
    const rawBefore = localStorage.getItem(DB_KEY);
    if (rawBefore !== null) {
      let latest;
      try { latest = JSON.parse(rawBefore); } catch (_) { throw new Error('შენახული მონაცემები დაზიანებულია'); }
      if (!latest || !latest.collections || typeof latest.collections !== 'object' || Array.isArray(latest.collections)) throw new Error('საცავის ფორმატი არასწორია');
      data = latest;
    }
    let draft = clone(data);
    const touched = new Set();
    function draftCol(name) {
      if (!/^[a-zA-Z0-9_/-]+$/.test(name) || ['__proto__', 'constructor', 'prototype'].includes(name)) throw new Error('არასწორი კოლექცია');
      if (!draft.collections[name]) draft.collections[name] = {};
      return draft.collections[name];
    }
    function checkedId(id) {
      const value = String(id);
      if (!value || ['__proto__', 'constructor', 'prototype'].includes(value)) throw new Error('არასწორი იდენტიფიკატორი');
      return value;
    }
    const tx = {
      genId,
      get(name, id) { return clone(draftCol(name)[checkedId(id)] || null); },
      list(name) { return Object.entries(draftCol(name)).map(([id, value]) => ({ id, data: clone(value) })); },
      set(name, id, value, merge = false) {
        id = checkedId(id); const c = draftCol(name); const clean = clone(value) || {};
        c[id] = merge && c[id] ? { ...c[id], ...clean } : clean; touched.add(name);
      },
      update(name, id, patch) {
        id = checkedId(id); const c = draftCol(name);
        if (!c[id]) { const e = new Error('ჩანაწერი ვერ მოიძებნა'); e.code = 'not-found'; throw e; }
        applyPatch(c[id], clone(patch)); touched.add(name);
      },
      add(name, value) { const id = genId(); this.set(name, id, value); return id; },
      remove(name, id) { delete draftCol(name)[checkedId(id)]; touched.add(name); },
      export() { return clone(draft); },
      replace(snapshot) {
        if (!snapshot || !snapshot.collections || typeof snapshot.collections !== 'object' || Array.isArray(snapshot.collections)) throw new Error('არასწორი ასლი');
        draft = clone(snapshot); touched.add('*');
      }
    };
    const result = callback(tx);
    if (result && typeof result.then === 'function') throw new Error('FMStore.transaction requires a synchronous callback');
    if (!touched.size) return clone(result);
    if (localStorage.getItem(DB_KEY) !== rawBefore) {
      const e = new Error('მონაცემები სხვა ფანჯარაში შეიცვალა. განაახლეთ და გაიმეორეთ მოქმედება.');
      e.code = 'conflict'; throw e;
    }
    draft.revision = (Number(data.revision) || 0) + 1;
    draft.updatedAt = new Date().toISOString();
    try { localStorage.setItem(DB_KEY, JSON.stringify(draft)); }
    catch (_) { const e = new Error('ბრაუზერის მეხსიერება სავსეა — ცვლილება ვერ შეინახა'); e.code = 'resource-exhausted'; throw e; }
    data = draft;
    notify(touched.size === 1 ? [...touched][0] : '*');
    return clone(result);
  }

  function notify(collectionName) {
    listeners.forEach((fn) => {
      try { fn(collectionName); } catch (e) { console.error(e); }
    });
  }

  // Another tab (e.g. member portal) changed the data → reload and notify.
  window.addEventListener('storage', (e) => {
    if (e.key !== DB_KEY) return;
    try { data = JSON.parse(e.newValue) || data; } catch (_) {}
    notify('*');
  });

  function col(name) {
    if (!data.collections[name]) data.collections[name] = {};
    return data.collections[name];
  }

  const Store = {
    genId,
    list(name) {
      return Object.entries(col(name)).map(([id, d]) => ({ id, data: clone(d) }));
    },
    get(name, id) {
      const c = col(name);
      return Object.prototype.hasOwnProperty.call(c, id) ? clone(c[id]) : null;
    },
    transaction,
    set(name, id, value, merge = false) { return transaction(tx => tx.set(name, id, value, merge)); },
    update(name, id, patch) { return transaction(tx => tx.update(name, id, patch)); },
    add(name, value) { return transaction(tx => tx.add(name, value)); },
    remove(name, id) { return transaction(tx => tx.remove(name, id)); },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    reset() {
      transaction(tx => tx.replace({ version: 1, revision: 0, seededAt: new Date().toISOString(), collections: window.FMSeed ? window.FMSeed({ genId }) : {} }));
      try {
        localStorage.removeItem(PAYMENTS_KEY);
        localStorage.removeItem('fh_member_session');
        localStorage.removeItem('fh_trainer_session');
        localStorage.removeItem('fh_flitt_pending');
      } catch (_) {}
    },
    export() { return clone(data); }
  };

  // Supports dotted field paths ("a.b": 1) like Firestore's updateDoc.
  function applyPatch(target, patch) {
    Object.entries(patch || {}).forEach(([key, value]) => {
      if (key.includes('.')) {
        const parts = key.split('.');
        if (parts.some(p => ['__proto__', 'constructor', 'prototype'].includes(p))) throw new Error('არასწორი ველი');
        let obj = target;
        for (let i = 0; i < parts.length - 1; i++) {
          if (!obj[parts[i]] || typeof obj[parts[i]] !== 'object') obj[parts[i]] = {};
          obj = obj[parts[i]];
        }
        obj[parts[parts.length - 1]] = value;
      } else {
        if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('არასწორი ველი');
        target[key] = value;
      }
    });
  }

  function getField(obj, path) {
    return String(path).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  }

  function compare(a, b) {
    if (a === b) return 0;
    if (a === undefined || a === null) return -1;
    if (b === undefined || b === null) return 1;
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return String(a) < String(b) ? -1 : 1;
  }

  function matchOp(value, op, target) {
    switch (op) {
      case '==': return value === target || (value == null && target == null);
      case '!=': return value !== target;
      case '<': return value != null && compare(value, target) < 0;
      case '<=': return value != null && compare(value, target) <= 0;
      case '>': return value != null && compare(value, target) > 0;
      case '>=': return value != null && compare(value, target) >= 0;
      case 'in': return Array.isArray(target) && target.includes(value);
      case 'not-in': return Array.isArray(target) && !target.includes(value);
      case 'array-contains': return Array.isArray(value) && value.includes(target);
      case 'array-contains-any': return Array.isArray(value) && Array.isArray(target) && target.some((t) => value.includes(t));
      default: return true;
    }
  }

  /** Runs a query: filters [{field, op, value}], orders [{field, dir}], limit */
  Store.query = function (name, { filters = [], orders = [], limit = null } = {}) {
    let rows = Store.list(name).filter((row) =>
      filters.every((f) => matchOp(getField(row.data, f.field), f.op, f.value))
    );
    if (orders.length) {
      rows.sort((x, y) => {
        for (const o of orders) {
          const c = compare(getField(x.data, o.field), getField(y.data, o.field));
          if (c !== 0) return o.dir === 'desc' ? -c : c;
        }
        return 0;
      });
    }
    if (limit != null) rows = rows.slice(0, limit);
    return rows;
  };

  // ── Firestore REST encoding ────────────────────────────────────────────
  function toFs(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'string') return { stringValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
    if (typeof v === 'object') {
      return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
    }
    return { stringValue: String(v) };
  }

  function fromFs(v) {
    if (!v || typeof v !== 'object') return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('booleanValue' in v) return v.booleanValue;
    if ('nullValue' in v) return null;
    if ('timestampValue' in v) return v.timestampValue;
    if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromFs(x)]));
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFs);
    return null;
  }

  const DOC_PREFIX = 'projects/fit-manager-demo/databases/(default)/documents';
  function toFsDoc(name, id, d) {
    const now = new Date().toISOString();
    return {
      name: `${DOC_PREFIX}/${name}/${id}`,
      fields: Object.fromEntries(Object.entries(d || {}).map(([k, x]) => [k, toFs(x)])),
      createTime: now,
      updateTime: now
    };
  }

  function json(body, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const OPS = {
    EQUAL: '==', NOT_EQUAL: '!=', LESS_THAN: '<', LESS_THAN_OR_EQUAL: '<=',
    GREATER_THAN: '>', GREATER_THAN_OR_EQUAL: '>=', IN: 'in', NOT_IN: 'not-in',
    ARRAY_CONTAINS: 'array-contains', ARRAY_CONTAINS_ANY: 'array-contains-any'
  };

  function collectFilters(where, out) {
    if (!where) return out;
    if (where.fieldFilter) {
      out.push({
        field: where.fieldFilter.field.fieldPath,
        op: OPS[where.fieldFilter.op] || '==',
        value: fromFs(where.fieldFilter.value)
      });
    } else if (where.compositeFilter) {
      (where.compositeFilter.filters || []).forEach((f) => collectFilters(f, out));
    } else if (where.unaryFilter) {
      const f = where.unaryFilter;
      if (f.op === 'IS_NULL') out.push({ field: f.field.fieldPath, op: '==', value: null });
      if (f.op === 'IS_NOT_NULL') out.push({ field: f.field.fieldPath, op: '!=', value: null });
    }
    return out;
  }

  async function readBody(init, request) {
    if (init && init.body != null) return typeof init.body === 'string' ? init.body : await new Response(init.body).text();
    if (request) { try { return await request.clone().text(); } catch (_) {} }
    return '';
  }

  async function handleFirestoreRest(url, method, bodyText) {
    const path = decodeURIComponent(url.pathname);
    const idx = path.indexOf('/documents');
    const rest = path.slice(idx + '/documents'.length);

    if (rest.startsWith(':runQuery')) {
      const body = bodyText ? JSON.parse(bodyText) : {};
      const q = body.structuredQuery || {};
      const name = q.from && q.from[0] && q.from[0].collectionId;
      const filters = collectFilters(q.where, []);
      const orders = (q.orderBy || []).map((o) => ({ field: o.field.fieldPath, dir: o.direction === 'DESCENDING' ? 'desc' : 'asc' }));
      const rows = Store.query(name, { filters, orders, limit: q.limit != null ? Number(q.limit) : null });
      if (!rows.length) return json([{ readTime: new Date().toISOString() }]);
      return json(rows.map((r) => ({ document: toFsDoc(name, r.id, r.data), readTime: new Date().toISOString() })));
    }

    const parts = rest.split('/').filter(Boolean);
    const name = parts[0];
    const id = parts[1];

    if (!id) {
      if (method === 'GET') {
        const orderBy = url.searchParams.get('orderBy');
        const orders = orderBy
          ? orderBy.split(',').map((s) => { const [field, dir] = s.trim().split(/\s+/); return { field, dir: (dir || 'asc').toLowerCase() }; })
          : [];
        const all = Store.query(name, { orders });
        const pageSize = Number(url.searchParams.get('pageSize') || 1000);
        const offset = Number(url.searchParams.get('pageToken') || 0);
        const page = all.slice(offset, offset + pageSize);
        const resp = { documents: page.map((r) => toFsDoc(name, r.id, r.data)) };
        if (offset + pageSize < all.length) resp.nextPageToken = String(offset + pageSize);
        return json(resp);
      }
      if (method === 'POST') {
        const body = bodyText ? JSON.parse(bodyText) : {};
        const d = fromFs({ mapValue: { fields: body.fields || {} } });
        const newId = url.searchParams.get('documentId') || genId();
        Store.set(name, newId, d);
        return json(toFsDoc(name, newId, d));
      }
    } else {
      if (method === 'GET') {
        const d = Store.get(name, id);
        if (!d) return json({ error: { code: 404, message: 'Document not found', status: 'NOT_FOUND' } }, 404);
        return json(toFsDoc(name, id, d));
      }
      if (method === 'PATCH') {
        const body = bodyText ? JSON.parse(bodyText) : {};
        const d = fromFs({ mapValue: { fields: body.fields || {} } });
        const mask = url.searchParams.getAll('updateMask.fieldPaths');
        if (mask.length) {
          const current = Store.get(name, id) || {};
          mask.forEach((k) => {
            if (Object.prototype.hasOwnProperty.call(d, k)) current[k] = d[k];
            else delete current[k];
          });
          Store.set(name, id, current);
        } else {
          Store.set(name, id, d);
        }
        return json(toFsDoc(name, id, Store.get(name, id)));
      }
      if (method === 'DELETE') {
        Store.remove(name, id);
        return json({});
      }
    }
    return json({ error: { code: 400, message: 'Unsupported demo request' } }, 400);
  }

  // ── Worker (auth / payments / email) emulation ─────────────────────────
  async function sha256Hex(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function makeToken(kind, id) { return `demo.${kind}.${btoa(unescape(encodeURIComponent(id)))}`; }
  function readToken(header) {
    const m = /^Bearer\s+demo\.(\w+)\.(.+)$/.exec(header || '');
    if (!m) return null;
    try { return { kind: m[1], id: decodeURIComponent(escape(atob(m[2]))) }; } catch (_) { return null; }
  }

  function loadPayments() {
    try { return JSON.parse(localStorage.getItem(PAYMENTS_KEY) || '{}'); } catch (_) { return {}; }
  }
  function savePayments(p) {
    try { localStorage.setItem(PAYMENTS_KEY, JSON.stringify(p)); } catch (_) {}
  }

  function findMemberByLogin(login) {
    const l = String(login || '').trim().toLowerCase();
    return Store.list('members').find((r) =>
      String(r.data.email || '').toLowerCase() === l || String(r.data.username || '').toLowerCase() === l
    );
  }

  // Mirrors worker/src/membership.js so an online payment behaves like the real one.
  function addMonthsPreserveDay(date, months = 1) {
    const source = new Date(date);
    const day = source.getDate();
    const target = new Date(source);
    target.setDate(1);
    target.setMonth(target.getMonth() + months);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(day, lastDay));
    return target;
  }
  function setToEndOfDay(date) { const d = new Date(date); d.setHours(23, 59, 59, 999); return d; }
  function computePeriod(plan, now) {
    const start = new Date(now);
    const days = Number(plan.durationDays) || 30;
    let end;
    if (days === 1) end = setToEndOfDay(start);
    else if (days % 30 === 0) end = setToEndOfDay(addMonthsPreserveDay(start, Math.round(days / 30)));
    else { const raw = new Date(start); raw.setDate(raw.getDate() + days); end = setToEndOfDay(raw); }
    return { startDate: start.toISOString(), endDate: end.toISOString() };
  }

  Store.completeDemoPayment = function (paymentId, outcome) {
    const payments = loadPayments();
    const p = payments[paymentId];
    if (!p || p.status !== 'pending') return p || null;
    if (outcome !== 'paid') {
      p.status = outcome || 'failed';
      savePayments(payments);
      return p;
    }
    const member = Store.get('members', p.memberId);
    const plan = Store.get('subscription_plans', p.planId);
    if (!member || !plan) { p.status = 'failed'; savePayments(payments); return p; }
    const now = new Date();
    const isRenewal = true;
    const { startDate, endDate } = computePeriod(plan, now);
    const payer = `${member.firstName || ''} ${member.lastName || ''}`.trim() + ' (Flitt)';
    Store.set('members', p.memberId, {
      status: 'active',
      subscriptionType: plan.type,
      subscriptionPrice: Number(plan.price || 0),
      subscriptionStartDate: startDate,
      subscriptionEndDate: endDate,
      remainingVisits: plan.remainingVisits == null ? null : Number(plan.remainingVisits),
      expiringEmailSent: false,
      lastMembershipPaymentMethod: 'FLITT',
      lastMembershipHandledByRole: 'member',
      lastMembershipHandledByFullName: payer,
      lastMembershipActionAt: now.toISOString(),
      lastMembershipAction: 'membership_renewal'
    }, true);
    Store.add('transactions', {
      type: 'membership_renewal',
      category: 'membership',
      amount: Number(plan.price || 0),
      memberId: p.memberId,
      memberName: `${member.firstName || ''} ${member.lastName || ''}`.trim(),
      personalId: member.personalId || '',
      subscriptionType: plan.type,
      subscriptionName: plan.name,
      paymentMethod: 'FLITT',
      note: `ონლაინ გადახდა • ${p.orderId}`,
      actorUserId: null,
      actorUsername: null,
      actorFullName: payer,
      actorRole: 'member',
      description: isRenewal ? `აბონემენტის განახლება: ${plan.name}` : `ახალი აბონემენტი: ${plan.name}`,
      createdAt: now.toISOString()
    });
    p.status = 'paid';
    p.paidAt = now.toISOString();
    savePayments(payments);
    return p;
  };

  Store.getDemoPayment = function (paymentId) { return loadPayments()[paymentId] || null; };

  async function handleWorker(url, method, bodyText, headers) {
    const path = url.pathname.replace(/\/+$/, '');
    const body = bodyText ? (() => { try { return JSON.parse(bodyText); } catch (_) { return {}; } })() : {};
    const auth = headers.get('Authorization') || headers.get('authorization');

    if (path === '/auth/session' && method === 'POST') {
      const row = findMemberByLogin(body.email);
      if (!row || !row.data.password || row.data.password !== String(body.password || '')) {
        return json({ error: 'Invalid credentials' }, 401);
      }
      return json({ token: makeToken('member', row.id), flitt_enabled: true, flitt_mode: 'test' });
    }

    if (path === '/auth/staff/session' && method === 'POST') {
      const hash = await sha256Hex(String(body.password || ''));
      const u = Store.list('users').find((r) =>
        String(r.data.username || '').toLowerCase() === String(body.username || '').toLowerCase() && r.data.passwordHash === hash
      );
      if (!u) return json({ error: 'Invalid credentials' }, 401);
      return json({ token: makeToken('staff', u.id) });
    }

    // Email system is disabled in the demo.
    if (path === '/email/send') return json({ skipped: true, reason: 'demo_mode' });

    if (path === '/payments/flitt/checkout' && method === 'POST') {
      const tok = readToken(auth);
      if (!tok || tok.kind !== 'member') return json({ error: 'ავტორიზაცია საჭიროა' }, 401);
      const member = Store.get('members', tok.id);
      const plan = Store.get('subscription_plans', body.membership_plan_id);
      if (!member) return json({ error: 'მომხმარებელი ვერ მოიძებნა' }, 404);
      if (!plan || plan.active === false) return json({ error: 'პლანი ვერ მოიძებნა' }, 404);
      const paymentId = genId(16);
      const payments = loadPayments();
      payments[paymentId] = {
        id: paymentId,
        orderId: 'DEMO-' + Date.now(),
        memberId: tok.id,
        planId: body.membership_plan_id,
        planName: plan.name,
        amount: Number(plan.price || 0),
        status: 'pending',
        createdAt: new Date().toISOString()
      };
      savePayments(payments);
      return json({ payment_id: paymentId, checkout_url: `${APP_BASE}member/demo-checkout.html?payment_id=${paymentId}` });
    }

    const statusMatch = /^\/payments\/([^/]+)\/status$/.exec(path);
    if (statusMatch && method === 'GET') {
      const p = Store.getDemoPayment(statusMatch[1]);
      if (!p) return json({ error: 'not_found' }, 404);
      return json({ status: p.status, amount: p.amount, plan: p.planName });
    }

    return json({ error: 'demo: unknown endpoint' }, 404);
  }

  // ── fetch interceptor ──────────────────────────────────────────────────
  const realFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const request = input instanceof Request ? input : null;
    const urlStr = request ? request.url : String(input);
    let url;
    try { url = new URL(urlStr, location.href); } catch (_) { return realFetch(input, init); }
    const method = String((init && init.method) || (request && request.method) || 'GET').toUpperCase();
    const headers = new Headers((init && init.headers) || (request && request.headers) || {});

    if (url.hostname === 'firestore.googleapis.com') {
      return handleFirestoreRest(url, method, await readBody(init, request));
    }
    if (url.hostname.endsWith('.workers.dev')) {
      return handleWorker(url, method, await readBody(init, request), headers);
    }
    return realFetch(input, init);
  };

  load();
  window.FMStore = Store;
})();
