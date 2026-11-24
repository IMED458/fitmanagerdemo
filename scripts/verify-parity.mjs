/** Checks that every panel still exposes its routes and key DOM anchors. Run: node scripts/verify-parity.mjs */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../', import.meta.url).pathname;
let failures = 0;
const check = (condition, description) => {
  if (!condition) { console.error('FAIL  ' + description); failures++; }
  else console.log('PASS  ' + description);
};

const admin = readFileSync(join(root, 'index.html'), 'utf8');
const trainer = readFileSync(join(root, 'trainer/index.html'), 'utf8');
const member = readFileSync(join(root, 'member/index.html'), 'utf8');
const adminTabs = ['dashboard','register','search','checkin','expired','products','finance','stats','users','qrmanage','trainers','settings'];
const trainerTabs = ['overview','clients','calendar','payments','settings'];
const memberTabs = ['overview','qr','sub','renew','visits','payments','workouts','status','history'];

for (const tab of adminTabs) {
  check(admin.includes(`id="${tab}" class="tab-content`) && admin.includes(`showTab('${tab}')`), `Admin/operator section: ${tab}`);
}
for (const tab of trainerTabs) check(trainer.includes(`navItem('${tab}'`), `Trainer route: ${tab}`);
for (const tab of memberTabs) check(member.includes(`navItem('${tab}'`), `Member route: ${tab}`);

const expectedAdminElements = [
  'loginUsername','adminPassword','loginSubmitBtn','registerBtn','searchInput',
  'checkinSearch','expiredList','productSearchInput','dashboardRecentTransactions',
  'todayVisits','totalMembers','activeMembers','expiredMembers','expiringMembers',
  'pausedMembers','smartcard-checkin-slot','smartcard-register-slot','main-nav'
];
for (const id of expectedAdminElements) check(admin.includes(`id="${id}"`), `Admin DOM contract: ${id}`);

for (const [name, markup] of [['admin',admin],['trainer',trainer],['member',member]]) {
  check(markup.includes('assets/js/demo/seed.js'), `Demo records retained: ${name}`);
  check(markup.includes('assets/js/demo/store.js'), `Browser-local persistence retained: ${name}`);
}

if (failures) { console.error(`\n${failures} structure check(s) failed.`); process.exit(1); }
console.log('\nAll structure checks passed.');
