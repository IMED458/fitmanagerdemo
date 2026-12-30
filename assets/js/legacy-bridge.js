/* The legacy page retains QR, card-reader and specialist member tools.
 * All accounting writes belong to the new atomic admin workspace. This bridge
 * only routes user actions; it never rewrites or migrates stored records.
 */
(function () {
  'use strict';
  window.FMLegacyReadOnlyFinance = true;
  const routes = {
    products: 'inventory', finance: 'finance', stats: 'reports', register: 'members', expired: 'members'
  };
  function navigate(route) { window.location.assign(new URL(`index.html#${route}`, window.location.href).href); }
  const actions = {
    openProductForm: 'inventory', saveProduct: 'inventory', deleteProduct: 'inventory',
    openProductRestockModal: 'inventory', openInventoryRestockModal: 'inventory', applyInventoryRestock: 'inventory', recordProductRestock: 'inventory',
    openProductSaleModal: 'sales', addProductToCart: 'sales', recordProductSale: 'sales', checkoutProductCart: 'sales',
    openDaySalesModal: 'finance', exportDailyClosurePdf: 'finance', openClearFinancesModal: 'finance', confirmClearFinances: 'finance', deleteTransactionEntry: 'finance',
    openMembershipPaymentModal: 'members', confirmMembershipPayment: 'members', renewMembership: 'members', showEditForm: 'members', saveEdit: 'members', deleteMember: 'members', confirmDelete: 'members'
  };
  function installActions() {
    Object.entries(actions).forEach(([name, route]) => {
      if (typeof window[name] === 'function' && !window[name].fmLedgerBridge) {
        const replacement = function () { navigate(route); return false; };
        replacement.fmLedgerBridge = true;
        window[name] = replacement;
      }
    });
    if (typeof window.showTab === 'function' && !window.showTab.fmLedgerBridge) {
      const show = window.showTab;
      const replacement = function (name) { return routes[name] ? navigate(routes[name]) : show.apply(this, arguments); };
      replacement.fmLedgerBridge = true;
      window.showTab = replacement;
    }
  }
  function installStoreGuard() {
    const store = window.FMStore;
    if (!store || store.fmLegacyGuard) return;
    const financial = name => name === 'products' || name === 'transactions' || String(name).startsWith('ledger_');
    const memberMoneyFields = ['subscriptionType', 'subscriptionPrice', 'baseSubscriptionPrice', 'subscriptionStartDate', 'subscriptionEndDate', 'trainerSessionIncluded', 'trainerSessionGifted', 'trainerSessionPrice', 'lastMembershipPaymentMethod', 'lastMembershipHandledAt'];
    function blocked() { const error = new Error('ფინანსური ცვლილებისთვის გახსენით ახალი მართვის პანელი. არსებული მონაცემები არ შეცვლილა.'); error.code = 'legacy-finance-read-only'; throw error; }
    function checkMember(name, id, value, op) {
      if (name !== 'members') return;
      const old = id ? store.get(name, id) : null;
      if (!old || op === 'remove' || op === 'add') blocked();
      if (!value) return;
      for (const field of memberMoneyFields) {
        if (Object.prototype.hasOwnProperty.call(value, field) && JSON.stringify(old[field] ?? null) !== JSON.stringify(value[field] ?? null)) blocked();
      }
    }
    ['set', 'update', 'add', 'remove'].forEach(op => {
      const original = store[op].bind(store);
      store[op] = function (name, id, value) {
        if (financial(name)) blocked();
        checkMember(name, op === 'add' ? null : id, op === 'add' ? id : value, op);
        return original(...arguments);
      };
    });
    const originalTransaction = store.transaction.bind(store);
    store.transaction = function (callback) {
      return originalTransaction(tx => {
        const wrapped = { ...tx };
        ['set', 'update', 'add', 'remove'].forEach(op => {
          wrapped[op] = function (name, id, value) {
            if (financial(name)) blocked();
            checkMember(name, op === 'add' ? null : id, op === 'add' ? id : value, op);
            return tx[op](...arguments);
          };
        });
        wrapped.replace = blocked;
        return callback(wrapped);
      });
    };
    store.reset = function () { navigate('settings'); return blocked(); };
    store.fmLegacyGuard = true;
  }
  function addNotice() {
    if (document.getElementById('fm-legacy-notice')) return;
    const style = document.createElement('style');
    style.textContent = '#fm-legacy-notice{position:sticky;top:0;z-index:10002;display:flex;align-items:center;justify-content:center;gap:18px;padding:11px 18px;background:#123e2d;color:#fff;font:14px/1.5 system-ui,sans-serif;box-shadow:0 2px 8px #0002}#fm-legacy-notice a{flex-shrink:0;color:#173e2e;background:#d8f2c3;padding:8px 12px;border-radius:7px;text-decoration:none;font-weight:700}#fm-legacy-notice span{max-width:760px}@media(max-width:650px){#fm-legacy-notice{align-items:flex-start;gap:8px;font-size:13px;padding:9px 10px}#fm-legacy-notice a{font-size:13px}}';
    document.head.appendChild(style);
    const notice = document.createElement('aside'); notice.id = 'fm-legacy-notice'; notice.setAttribute('aria-label', 'ახალი მართვის პანელი');
    const message = document.createElement('span');
    message.textContent = 'მარაგები, გაყიდვები, აბონემენტების ცვლილება და ფინანსები ახალ პანელში იმართება. აქ ხელმისაწვდომია QR და ბარათის წამკითხველის ინსტრუმენტები.';
    const link = document.createElement('a'); link.href = 'index.html#overview'; link.textContent = 'ახალი პანელი';
    notice.append(message, link); document.body.prepend(notice);
    const reset = document.getElementById('fm-demo-reset'); if (reset) reset.hidden = true;
  }
  // Deferred scripts execute before DOMContentLoaded; the module may finish in
  // either order, so install once now and again when all modules have evaluated.
  installStoreGuard(); installActions();
  document.addEventListener('submit', event => {
    if (event.target && event.target.id === 'registrationForm') { event.preventDefault(); event.stopImmediatePropagation(); navigate('members'); }
  }, true);
  function ready() { installStoreGuard(); installActions(); addNotice(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true }); else ready();
  window.addEventListener('load', ready, { once: true });
})();
