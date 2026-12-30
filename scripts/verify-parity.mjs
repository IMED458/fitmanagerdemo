/** Checks new admin entry points, delegated UI actions, and retained portal contracts.
 * Run: node scripts/verify-parity.mjs
 * This is a source/structure check, not a substitute for browser visual QA.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { Script } from 'node:vm';

const root = new URL('../', import.meta.url).pathname;
let failures = 0;
const check = (condition, description) => {
  if (!condition) { console.error('FAIL  ' + description); failures++; }
  else console.log('PASS  ' + description);
};

const admin = readFileSync(join(root, 'index.html'), 'utf8');
const workspace = readFileSync(join(root, 'assets/js/admin-workspace.js'), 'utf8');
const legacy = readFileSync(join(root, 'legacy.html'), 'utf8');
const trainer = readFileSync(join(root, 'trainer/index.html'), 'utf8');
const member = readFileSync(join(root, 'member/index.html'), 'utf8');
const adminTabs = ['dashboard','register','search','checkin','expired','products','finance','stats','users','qrmanage','trainers','settings'];
const trainerTabs = ['overview','clients','calendar','payments','settings'];
const memberTabs = ['overview','qr','sub','renew','visits','payments','workouts','status','history'];

for (const tab of adminTabs) {
  check(legacy.includes(`id="${tab}" class="tab-content`) && legacy.includes(`showTab('${tab}')`), `Preserved legacy section: ${tab}`);
}
for (const tab of trainerTabs) check(trainer.includes(`navItem('${tab}'`), `Trainer route: ${tab}`);
for (const tab of memberTabs) check(member.includes(`navItem('${tab}'`), `Member route: ${tab}`);

const expectedAdminElements = [
  'loginUsername','adminPassword','loginSubmitBtn','registerBtn','searchInput',
  'checkinSearch','expiredList','productSearchInput','dashboardRecentTransactions',
  'todayVisits','totalMembers','activeMembers','expiredMembers','expiringMembers',
  'pausedMembers','smartcard-checkin-slot','smartcard-register-slot','main-nav'
];
check(expectedAdminElements.every(id => legacy.includes(`id="${id}"`)), 'Legacy QR/member/card DOM anchors retained');

const shellIds = ['login', 'app', 'sidebar', 'topbar', 'page', 'modal', 'toasts', 'nav-overlay'];
check(shellIds.every(id => admin.includes(`id="${id}"`)), 'New admin shell has all required rendering and accessibility anchors');
check(admin.includes('lang="ka"') && admin.includes('aria-live="polite"') && admin.includes('aria-labelledby="modal-title"'), 'Georgian language, live feedback and named dialogs are declared');

const requiredAssets = ['assets/js/demo/seed.js', 'assets/js/demo/store.js', 'assets/js/admin-ledger.js', 'assets/js/admin-workspace.js', 'assets/css/admin-workspace.css'];
check(requiredAssets.every(path => admin.includes(path) && existsSync(join(root, path))), 'New workspace loads its existing local store, ledger, controller and styles');
check(admin.indexOf('assets/js/demo/store.js') < admin.indexOf('assets/js/admin-ledger.js') && admin.indexOf('assets/js/admin-ledger.js') < admin.indexOf('assets/js/admin-workspace.js'), 'Store and ledger load before the workspace controller');

const newRoutes = ['Overview','Members','Sales','Inventory','Finance','Reports','Team','History','Settings'];
check(newRoutes.every(name => workspace.includes(`function render${name}(`)), 'All nine admin sections have renderers');

const handlers = new Set([...workspace.matchAll(/case '([^']+)':/g)].map(m => m[1]));
const actionNames = new Set([
  ...[...workspace.matchAll(/button\('[^']*','([^']+)'/g)].map(m => m[1]),
  ...[...workspace.matchAll(/data-action="([^"$]+)"/g)].map(m => m[1])
]);
const missingActions = [...actionNames].filter(name => !handlers.has(name));
check(missingActions.length === 0, `${actionNames.size} rendered actions have delegated handlers${missingActions.length ? ': ' + missingActions.join(', ') : ''}`);

const forms = new Set([...workspace.matchAll(/data-form="([^"$]+)"/g)].map(m => m[1]));
const submittedForms = new Set([...workspace.matchAll(/kind==='([^']+)'/g)].map(m => m[1]));
const missingForms = [...forms].filter(name => !submittedForms.has(name));
check(missingForms.length === 0 && forms.size >= 14, `All ${forms.size} data-entry forms have submission paths${missingForms.length ? ': ' + missingForms.join(', ') : ''}`);
check(workspace.includes("document.addEventListener('submit'") && workspace.includes("document.addEventListener('click'"), 'Delegated form and button listeners are registered');
check(workspace.includes("'demo-login'") && workspace.includes("data-role=\"admin\"") && workspace.includes("data-role=\"operator\"") && forms.has('login'), 'Public demo role buttons and ordinary account login are present');

check(legacy.includes('assets/js/legacy-bridge.js') && existsSync(join(root, 'assets/js/legacy-bridge.js')), 'Legacy page loads the finance routing and write guard');
check(readFileSync(join(root, 'admin/index.html'), 'utf8').includes('url=../'), 'Separate /admin/ entry leads to the new workspace');

for (const path of ['assets/js/admin-workspace.js', 'assets/js/admin-ledger.js', 'assets/js/demo/store.js', 'assets/js/demo/seed.js', 'assets/js/legacy-bridge.js']) {
  try { new Script(readFileSync(join(root, path), 'utf8'), { filename: path }); check(true, `JavaScript parses: ${path}`); }
  catch (error) { check(false, `JavaScript parses: ${path} — ${error.message}`); }
}

for (const [name, markup] of [['admin',admin],['trainer',trainer],['member',member]]) {
  check(markup.includes('assets/js/demo/seed.js'), `Demo records retained: ${name}`);
  check(markup.includes('assets/js/demo/store.js'), `Browser-local persistence retained: ${name}`);
}

if (failures) { console.error(`\n${failures} structure check(s) failed.`); process.exit(1); }
console.log('\nAll workspace and preserved-portal structure checks passed.');
