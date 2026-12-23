import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read=async p=>readFile(new URL(p,import.meta.url),'utf8');
test('student profile uses the approved compact profile dashboard layout',async()=>{
 const html=await read('../profile.html');
 for(const token of ['My Learning','My Plan','Academic Information','Personal information','Notifications &amp; settings','Community profile &amp; privacy','profile-shortcuts','role_system_access_status','staff-profile.html']) assert.ok(html.includes(token),`missing ${token}`);
 assert.match(html,/primaryRole !== 'student'[\s\S]*?staff-profile\.html/);
});
test('staff roles are routed to a distinct role-aware profile, not the student layout',async()=>{
 const page=await read('../staff-profile.html'),js=await read('../staff-profile.js');
 for(const role of ['lecturer','hoc','ahoc']) assert.ok(js.includes(role));
 assert.match(js,/roleCopy/);assert.match(page,/staff-dashboard\.html/);
 assert.match(js,/location\.replace\('profile\.html'\)/);
 assert.doesNotMatch(page,/pn-bottom|practice\.html|materials\.html/);
});

test('profile page has valid main markup, the approved brand bar, and an interactive plan card', async()=>{
 const html=await read('../profile.html');
 assert.doesNotMatch(html,/<\\/main>ain>/);
 assert.match(html,/class="profile-brandbar"/);
 assert.match(html,/class="profile-settings-button"/);
 assert.match(html,/id="planShortcut"/);
 assert.match(html,/PrimePro\\.openPlans\\(\\)/);
 assert.match(html,/id="planSummary"/);
});
