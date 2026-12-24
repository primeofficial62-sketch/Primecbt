import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read=async p=>readFile(new URL(p,import.meta.url),'utf8');
test('student profile matches the approved compact profile layout and preserves live user data',async()=>{
 const html=await read('../profile.html');
 const styles=await Promise.all([read('../assets/phase4-profile-inline-1.css'),read('../assets/phase4-profile-inline-2.css')]);
 const source=html+'\n'+styles.join('\n');
 for(const token of ['PRIME CBT','academic-eyebrow','academicUniversity','academicDeptLevel','courseCount','My Learning','Progress and history','My Plan','Subscription and access','Personal information','Notifications','Privacy and security','Help and support','About PRIME CBT','signOutButton','pn-bottom','Verified student']) assert.ok(html.includes(token),`missing ${token}`);
 assert.match(source,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(source,/height:116px!important;min-height:116px!important;max-height:116px!important/);
 assert.match(html,/student_department_courses/);
 assert.match(html,/verifiedBadge/);
 assert.match(html,/href="practice-history\.html"/);
 assert.match(html,/href="my-courses\.html"/);
 assert.match(html,/href="account\.html"/);
 assert.match(html,/auth\.signOut\(\)/);
 assert.match(source,/background:#070D1C/);
 assert.match(source,/background:#10182B/);
});
test('staff roles remain routed to a separate role-aware profile',async()=>{
 const page=await read('../staff-profile.html'),js=await read('../staff-profile.js');
 for(const role of ['lecturer','hoc','ahoc']) assert.ok(js.includes(role));
 assert.match(js,/roleCopy/);assert.match(page,/staff-dashboard\.html/);
 assert.match(js,/location\.replace\('profile\.html'\)/);
 assert.doesNotMatch(page,/pn-bottom|practice\.html|materials\.html/);
});
test('profile brand bar stays compact and settings remain available in profile menu',async()=>{
 const html=await read('../profile.html');
 assert.match(html,/class="profile-brandbar"/);
 assert.match(html,/href="settings\.html#view-notification-preferences"/);
 assert.match(html,/href="settings\.html#securitySection"/);
 assert.doesNotMatch(html,/class="profile-settings-button"/);
});
