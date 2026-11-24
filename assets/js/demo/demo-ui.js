// Fit Manager demo — small floating helper: demo logins, panel links, data reset.
(function () {
  'use strict';
  const base = window.FM_BASE || '/';
  const KEY = 'fitmanager_demo_ui_open';

  // Open by default on wide screens; on phones start collapsed so it never covers the form.
  let open = window.innerWidth >= 700;
  try { const saved = localStorage.getItem(KEY); if (saved !== null) open = saved === '1'; } catch (_) {}

  const css = `
    #fm-demo{position:fixed;left:12px;bottom:12px;z-index:1150;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:12px;color:#e2e8f0}
    #fm-demo .fm-pill{display:flex;align-items:center;gap:6px;padding:7px 12px;border-radius:999px;background:linear-gradient(135deg,#047857,#059669);color:#fff;font-weight:800;border:0;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.35);letter-spacing:.04em}
    #fm-demo .fm-card{width:min(290px,calc(100vw - 24px));margin-bottom:8px;padding:14px;border-radius:14px;background:rgba(15,23,42,.97);border:1px solid #334155;box-shadow:0 10px 30px rgba(0,0,0,.45)}
    #fm-demo h4{margin:0 0 8px;font-size:13px;font-weight:900;color:#fff}
    #fm-demo table{width:100%;border-collapse:collapse;margin-bottom:10px}
    #fm-demo td{padding:4px 2px;border-bottom:1px solid #1e293b;vertical-align:top}
    #fm-demo td:first-child{color:#94a3b8}
    #fm-demo code{background:#1e293b;padding:1px 5px;border-radius:5px;color:#6ee7b7}
    #fm-demo .fm-links{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
    #fm-demo .fm-links a,#fm-demo .fm-reset{flex:1;text-align:center;padding:6px 8px;border-radius:8px;background:#1e293b;color:#e2e8f0;text-decoration:none;font-weight:700;border:1px solid #334155;cursor:pointer;font-size:12px}
    #fm-demo .fm-links a:hover{background:#334155}
    #fm-demo .fm-reset{width:100%;background:transparent;color:#f87171;border-color:#7f1d1d}
    #fm-demo .fm-note{color:#64748b;margin:0 0 8px;line-height:1.4}
    @media print{#fm-demo{display:none}}
  `;

  function render() {
    let root = document.getElementById('fm-demo');
    if (!root) {
      const style = document.createElement('style');
      style.textContent = css;
      document.head.appendChild(style);
      root = document.createElement('div');
      root.id = 'fm-demo';
      document.body.appendChild(root);
    }
    root.innerHTML = `
      ${open ? `
      <div class="fm-card" role="dialog" aria-label="დემო ინფორმაცია">
        <h4>Fit Manager — დემო ვერსია</h4>
        <p class="fm-note">ყველა მონაცემი ინახება მხოლოდ ამ ბრაუზერში (localStorage). მეილები არ იგზავნება.</p>
        <table>
          <tr><td>ადმინი</td><td><code>admin</code> / <code>demo123</code></td></tr>
          <tr><td>ოპერატორი</td><td><code>operator</code> / <code>demo123</code></td></tr>
          <tr><td>ტრენერი</td><td><code>demo</code> / <code>demo123</code></td></tr>
          <tr><td>მომხმარებელი</td><td><code>demo</code> / <code>demo123</code></td></tr>
        </table>
        <div class="fm-links">
          <a href="${base}">ადმინი</a>
          <a href="${base}trainer/">ტრენერი</a>
          <a href="${base}member/">მომხმარებელი</a>
        </div>
        <button type="button" class="fm-reset" id="fm-demo-reset"><i class="fas fa-rotate-left"></i> დემო მონაცემების განულება</button>
      </div>` : ''}
      <button type="button" class="fm-pill" id="fm-demo-toggle" aria-expanded="${open}">
        <i class="fas fa-flask"></i> DEMO ${open ? '<i class="fas fa-chevron-down"></i>' : '<i class="fas fa-chevron-up"></i>'}
      </button>`;
    root.querySelector('#fm-demo-toggle').onclick = () => {
      open = !open;
      try { localStorage.setItem(KEY, open ? '1' : '0'); } catch (_) {}
      render();
    };
    const reset = root.querySelector('#fm-demo-reset');
    if (reset) reset.onclick = () => {
      if (!confirm('წაიშალოს ყველა ცვლილება და აღდგეს საწყისი დემო მონაცემები?')) return;
      window.FMStore && window.FMStore.reset();
      location.reload();
    };
  }

  // Logging in closes the card, so it never covers the navigation.
  const collapse = () => { if (open) { open = false; render(); } };
  document.addEventListener('submit', (e) => { if (e.target.id === 'login-form') collapse(); });
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#loginSubmitBtn')) collapse(); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
