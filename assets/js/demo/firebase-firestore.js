// Fit Manager demo — stand-in for firebase-firestore.js (modular v9 API).
// Backed by window.FMStore (assets/js/demo/store.js), i.e. localStorage.
const Store = window.FMStore;

const tick = () => new Promise((r) => setTimeout(r, 0));

class Firestore { constructor(app) { this.app = app; this.type = 'firestore'; } }

class CollectionReference {
  constructor(db, path) { this.firestore = db; this.path = path; this.id = path; this.type = 'collection'; }
}

class DocumentReference {
  constructor(db, collectionPath, id) {
    this.firestore = db;
    this.parent = new CollectionReference(db, collectionPath);
    this.id = id;
    this.path = `${collectionPath}/${id}`;
    this.type = 'document';
  }
}

class Query {
  constructor(ref, constraints = []) {
    this.firestore = ref.firestore;
    this._collection = ref instanceof Query ? ref._collection : ref.path;
    this._constraints = (ref instanceof Query ? ref._constraints : []).concat(constraints);
    this.type = 'query';
  }
}

class DocumentSnapshot {
  constructor(ref, data) { this.ref = ref; this.id = ref.id; this._data = data; this.metadata = { hasPendingWrites: false, fromCache: false }; }
  exists() { return this._data != null; }
  data() { return this._data == null ? undefined : JSON.parse(JSON.stringify(this._data)); }
  get(field) { return String(field).split('.').reduce((o, k) => (o == null ? undefined : o[k]), this._data); }
}
class QueryDocumentSnapshot extends DocumentSnapshot {}

class QuerySnapshot {
  constructor(query, docs, changes) {
    this.query = query;
    this.docs = docs;
    this.size = docs.length;
    this.empty = docs.length === 0;
    this._changes = changes || docs.map((d, i) => ({ type: 'added', doc: d, oldIndex: -1, newIndex: i }));
    this.metadata = { hasPendingWrites: false, fromCache: false };
  }
  forEach(cb, thisArg) { this.docs.forEach(cb, thisArg); }
  docChanges() { return this._changes; }
}

export function getFirestore(app) { return new Firestore(app); }
export function initializeFirestore(app) { return new Firestore(app); }
export function connectFirestoreEmulator() {}
export function enableIndexedDbPersistence() { return Promise.resolve(); }

function joinPath(path, segments) {
  return [path, ...segments].filter(Boolean).join('/').split('/').filter(Boolean);
}

export function collection(parent, path, ...more) {
  const db = parent instanceof Firestore ? parent : parent.firestore;
  const base = parent instanceof DocumentReference ? parent.path : '';
  return new CollectionReference(db, joinPath(base ? `${base}/${path}` : path, more).join('/'));
}

export function doc(parent, path, ...more) {
  if (parent instanceof CollectionReference) {
    return new DocumentReference(parent.firestore, parent.path, path || Store.genId());
  }
  const parts = joinPath(path, more);
  const id = parts.pop();
  return new DocumentReference(parent, parts.join('/'), id);
}

export function where(field, op, value) { return { kind: 'where', field: String(field), op, value }; }
export function orderBy(field, dir = 'asc') { return { kind: 'orderBy', field: String(field), dir }; }
export function limit(n) { return { kind: 'limit', n }; }
export function limitToLast(n) { return { kind: 'limit', n }; }
export function query(ref, ...constraints) { return new Query(ref, constraints); }

function runQuery(q) {
  const colPath = q instanceof Query ? q._collection : q.path;
  const constraints = q instanceof Query ? q._constraints : [];
  const filters = constraints.filter((c) => c.kind === 'where');
  const orders = constraints.filter((c) => c.kind === 'orderBy');
  const lim = constraints.filter((c) => c.kind === 'limit').pop();
  const rows = Store.query(colPath, { filters, orders, limit: lim ? lim.n : null });
  const db = q.firestore;
  return rows.map((r) => new QueryDocumentSnapshot(new DocumentReference(db, colPath, r.id), r.data));
}

export async function getDocs(q) { await tick(); return new QuerySnapshot(q, runQuery(q)); }
export const getDocsFromServer = getDocs;
export const getDocsFromCache = getDocs;

export async function getDoc(ref) { await tick(); return new DocumentSnapshot(ref, Store.get(ref.parent.path, ref.id)); }
export const getDocFromServer = getDoc;
export const getDocFromCache = getDoc;

export async function setDoc(ref, value, options = {}) {
  await tick();
  Store.set(ref.parent.path, ref.id, resolveSentinels(value, Store.get(ref.parent.path, ref.id)), Boolean(options && (options.merge || options.mergeFields)));
}

export async function updateDoc(ref, value, ...rest) {
  await tick();
  let patch = value;
  if (typeof value === 'string') { patch = { [value]: rest[0] }; for (let i = 1; i + 1 < rest.length; i += 2) patch[rest[i]] = rest[i + 1]; }
  Store.update(ref.parent.path, ref.id, resolveSentinels(patch, Store.get(ref.parent.path, ref.id)));
}

export async function addDoc(colRef, value) {
  await tick();
  const id = Store.add(colRef.path, resolveSentinels(value, null));
  return new DocumentReference(colRef.firestore, colRef.path, id);
}

export async function deleteDoc(ref) { await tick(); Store.remove(ref.parent.path, ref.id); }

// ── Sentinels (serverTimestamp / increment / arrayUnion / arrayRemove / deleteField)
const SENTINEL = '__fm_sentinel__';
export function serverTimestamp() { return { [SENTINEL]: 'ts' }; }
export function increment(n) { return { [SENTINEL]: 'inc', n }; }
export function arrayUnion(...items) { return { [SENTINEL]: 'union', items }; }
export function arrayRemove(...items) { return { [SENTINEL]: 'remove', items }; }
export function deleteField() { return { [SENTINEL]: 'delete' }; }

function resolveSentinels(value, current) {
  const out = {};
  Object.entries(value || {}).forEach(([k, v]) => {
    if (v && typeof v === 'object' && v[SENTINEL]) {
      const prev = current ? current[k] : undefined;
      switch (v[SENTINEL]) {
        case 'ts': out[k] = new Date().toISOString(); break;
        case 'inc': out[k] = Number(prev || 0) + Number(v.n || 0); break;
        case 'union': out[k] = Array.from(new Set([...(Array.isArray(prev) ? prev : []), ...v.items])); break;
        case 'remove': out[k] = (Array.isArray(prev) ? prev : []).filter((x) => !v.items.includes(x)); break;
        case 'delete': out[k] = null; break;
      }
    } else {
      out[k] = v;
    }
  });
  return out;
}

export const Timestamp = {
  now() { const d = new Date(); return { toDate: () => d, toMillis: () => d.getTime(), seconds: Math.floor(d.getTime() / 1000), nanoseconds: 0 }; },
  fromDate(d) { return { toDate: () => d, toMillis: () => d.getTime(), seconds: Math.floor(d.getTime() / 1000), nanoseconds: 0 }; }
};

// ── Batches / transactions (simple sequential emulation)
export function writeBatch() {
  const ops = [];
  return {
    set(ref, v, o) { ops.push(() => setDoc(ref, v, o)); return this; },
    update(ref, v) { ops.push(() => updateDoc(ref, v)); return this; },
    delete(ref) { ops.push(() => deleteDoc(ref)); return this; },
    async commit() { for (const op of ops) await op(); }
  };
}
export async function runTransaction(db, fn) {
  const ops = [];
  const tx = {
    get: (ref) => getDoc(ref),
    set(ref, v, o) { ops.push(() => setDoc(ref, v, o)); return tx; },
    update(ref, v) { ops.push(() => updateDoc(ref, v)); return tx; },
    delete(ref) { ops.push(() => deleteDoc(ref)); return tx; }
  };
  const result = await fn(tx);
  for (const op of ops) await op();
  return result;
}

// ── Realtime listeners
export function onSnapshot(target, ...args) {
  let opts = {};
  if (args[0] && typeof args[0] === 'object' && !('next' in args[0]) && typeof args[0] !== 'function') opts = args.shift();
  let next = args[0]; let error = args[1];
  if (next && typeof next === 'object') { error = next.error; next = next.next; }
  void opts;

  const isDoc = target instanceof DocumentReference;
  const colPath = isDoc ? target.parent.path : (target instanceof Query ? target._collection : target.path);
  let prev = null; // Map id -> json
  let cancelled = false;

  const emit = () => {
    if (cancelled) return;
    try {
      if (isDoc) {
        const current = Store.get(colPath, target.id);
        const json = JSON.stringify(current);
        if (prev === json) return; // some other document in the collection changed
        prev = json;
        next && next(new DocumentSnapshot(target, current));
        return;
      }
      const docs = runQuery(target);
      const cur = new Map(docs.map((d) => [d.id, JSON.stringify(d._data)]));
      let changes;
      if (prev === null) {
        changes = docs.map((d, i) => ({ type: 'added', doc: d, oldIndex: -1, newIndex: i }));
      } else {
        changes = [];
        docs.forEach((d, i) => {
          if (!prev.has(d.id)) changes.push({ type: 'added', doc: d, oldIndex: -1, newIndex: i });
          else if (prev.get(d.id) !== cur.get(d.id)) changes.push({ type: 'modified', doc: d, oldIndex: i, newIndex: i });
        });
        prev.forEach((json, id) => {
          if (!cur.has(id)) changes.push({ type: 'removed', doc: new QueryDocumentSnapshot(new DocumentReference(target.firestore, colPath, id), JSON.parse(json)), oldIndex: -1, newIndex: -1 });
        });
        if (!changes.length) return; // nothing relevant changed
      }
      prev = cur;
      next && next(new QuerySnapshot(target, docs, changes));
    } catch (e) {
      console.error('[demo onSnapshot]', e);
      error && error(e);
    }
  };

  setTimeout(emit, 0);
  const unsub = Store.subscribe((changed) => {
    if (changed === '*' || changed === colPath) setTimeout(emit, 0);
  });
  return () => { cancelled = true; unsub(); };
}
