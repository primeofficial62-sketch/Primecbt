import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('Connect is a top-level Community space, separate from Announcements', () => {
  const html = read('community.html');
  assert.match(html, /id="announcementsSpaceTab"/);
  assert.match(html, /id="connectSpaceTab"/);
  assert.match(html, /id="connectRoot"/);
  assert.match(html, /connect\.js\?v=/);
  assert.match(html, /connect\.js\?v=20270101-connect-d1-v1/);
  assert.match(html, /connect\.css\?v=/);
  assert.ok(html.indexOf('prime-auth.js') < html.indexOf('connect.js'), 'Shared Auth must load before Connect.');
});

test('Connect client code parses and implements the people, group and DM views', () => {
  const source = read('connect.js');
  assert.doesNotThrow(() => new Function(source));
  for (const marker of ["connectRequest('list_groups')","connectRequest('list_dms')","connectRequest('list_group_messages'","connectRequest('send_group_message'","connectRequest('send_dm_message'","connectRequest('directory'",'connectChatView']) {
    assert.ok(source.includes(marker), 'Missing Connect feature marker: ' + marker);
  }
});

test('Student discovery uses the full-height directory instead of a horizontal profile strip', () => {
  const html = read('community.html');
  const css = read('connect.css');
  assert.ok(html.includes('id="connectDirectoryPanel"'));
  assert.ok(html.includes('id="connectDirectorySearch"'));
  assert.match(css, /connect-directory-panel/);
  assert.doesNotMatch(html, /connectPeopleRow|connect-people-viewport/);
});

test('Main admin can manage group names, descriptions, icons and visibility', () => {
  const admin = read('admin/admin.html');
  const api = read('api/admin.js');
  assert.ok(admin.includes("id:'connectgroups'"));
  assert.ok(admin.includes("key:'cover_image_url',label:'Group icon URL',type:'text'"));
  assert.ok(api.includes('connect_groups: { cols:'));
  assert.ok(api.includes("connect_groups:'connectgroups'"));
  assert.ok(api.includes('Only the main administrator can manage official Connect groups.'));
});

test('Legacy Connect URL opens the new Community Connect tab', () => {
  const html = read('connect.html');
  assert.match(html, /community\.html\?tab=connect/);
  assert.doesNotMatch(html, /url=home\.html/);
});

test('Connect group RLS requires admin creation and membership-scoped group messages', () => {
  const migration = read('supabase/migrations/20261217184000_prime_connect_group_membership_security.sql');
  assert.match(migration, /drop policy if exists connect_private_preview_gate on public\.connect_groups/);
  assert.match(migration, /connect_group_messages_read[\s\S]*?connect_is_group_member|connect_group_messages_read[\s\S]*?connect_group_members/);
  const adminPolicy = read('supabase/migrations/20261217180000_prime_connect_admin_group_controls.sql');
  assert.match(adminPolicy, /imodumicheal519@gmail\.com/);
});

test('Private message notifications use the existing Home notifications table', () => {
  const migration = read('supabase/migrations/20261217183000_prime_connect_private_message_notifications.sql');
  assert.match(migration, /insert into public\.notifications/);
  assert.match(migration, /community\.html\?tab=connect/);
});

test('Connect supports attachments, voice notes, replies, reactions and read receipts', () => {
  const html = read('community.html');
  const js = read('connect.js');
  const css = read('connect.css');
  for (const id of ['connectAttachmentInput','connectAttachButton','connectSendButton','connectReplyPreview','connectGroupDetails','connectGroupInfoTrigger','connectAddAll','connectInviteCopy','connectInviteRegenerate','connectInviteRevoke','connectVoicePreview','connectVoiceWaveform','connectChooseMedia','connectChooseDocument','connectAllowMemberInvites','connectGroupVisibility']) {
    assert.ok(html.includes('id="'+id+'"'), 'Missing Connect control: '+id);
  }
  assert.doesNotMatch(html, /id="connectInviteWhatsApp"|id="connectInviteShare"/);
  assert.match(js, /messageLoadSeq/);
  assert.match(js, /primeConnectChat/);
  for (const marker of ['connect-attachments','connectFileToken','signedAttachment','MediaRecorder','reply_to_id','seen_count','read_at']) {
    assert.ok(js.includes(marker), 'Missing Connect messaging feature: '+marker);
  }
  assert.match(css,/connect-attachment-image/);
  assert.match(css,/connect-voice-note/);
  assert.match(css,/connect-group-details/);
  assert.match(css,/connect-attachment-sheet/);
});

test('Connect has private attachment storage and server-enforced messaging permissions', () => {
  const migration = read('supabase/migrations/20261217190000_prime_connect_messaging_completion.sql');
  const cleanup = read('supabase/migrations/20261217192000_prime_connect_rls_policy_cleanup.sql');
  assert.match(migration,/connect-attachments/);
  assert.match(migration,/connect_user_blocks/);
  assert.match(migration,/connect_accept_group_invite/);
  assert.match(migration,/connect_message_reports/);
  assert.match(cleanup,/connect_guard_message_update/);
  assert.match(cleanup,/connect_can_access_attachment/);
});

test('Connect invitations and moderation evidence are stored in D1', () => {
  const js=read('connect.js'),handler=read('src/handlers/connect.mjs'),migration=read('migrations/0027_prime_connect_d1_core.sql'),extra=read('migrations/0028_prime_connect_safety_and_collaboration.sql'),admin=read('api/admin-d1.js');
  assert.ok(js.includes("connectRequest('create_invite'"));
  assert.ok(js.includes("connectRequest('report_message'"));
  assert.ok(handler.includes('token_hash'));
  assert.ok(handler.includes('action==="report_message"'));
  assert.ok(migration.includes('CREATE TABLE IF NOT EXISTS connect_group_invites'));
  assert.ok(extra.includes('ALTER TABLE connect_message_reports ADD COLUMN resolution_note'));
  assert.ok(admin.includes('connect_message_reports:'));
});

test('Connect group invitations use D1 token actions and survive login redirects', () => {
  const js=read('connect.js'),handler=read('src/handlers/connect.mjs');
  assert.ok(js.includes("get('invite')"));
  assert.ok(js.includes("connectRequest('preview_invite'"));
  assert.ok(js.includes("connectRequest('accept_invite'"));
  assert.ok(handler.includes('token_hash'));
});
test('Connect chat search and unread/read receipts use D1-backed conversation data', () => {
  const html=read('community.html'),js=read('connect.js'),handler=read('src/handlers/connect.mjs'),migration=read('migrations/0027_prime_connect_d1_core.sql');
  assert.ok(html.includes('id="connectChatSearchToggle"'));
  assert.ok(html.includes('id="connectChatSearchInput"'));
  assert.ok(js.includes('function filterChatMessages'));
  assert.ok(js.includes('seen_count'));
  assert.ok(handler.includes('connect_group_message_reads'));
  assert.ok(migration.includes('connect_group_message_reads'));
  assert.ok(js.includes('You: '));
});
test('Group member profiles are exposed through membership-scoped D1 queries', () => {
  const handler=read('src/handlers/connect.mjs'),migration=read('migrations/0027_prime_connect_d1_core.sql'),js=read('connect.js');
  assert.ok(handler.includes('action==="list_group_members"'));
  assert.ok(handler.includes('isMember(db,gid,uid)'));
  assert.ok(migration.includes('connect_group_members_user_idx'));
  assert.ok(js.includes("connectRequest('list_group_members'"));
});
test('Community header shows the approved PRIME CBT identity and has no plus button', () => {
  const html = read('community.html');
  assert.match(html, /community-brand-copy[\s\S]*?<h1>PRIME CBT<\/h1>[\s\S]*?<p>Student community<\/p>/);
  assert.doesNotMatch(html, /connectDirectoryOpen|>＋</);
  assert.match(html, /prime-cbt-app-icon\.svg/);
});
test('Connect administrator capabilities are checked against D1 admin roles', () => {
  const handler=read('src/handlers/connect.mjs'),js=read('connect.js');
  assert.ok(handler.includes('admin_accounts'));
  assert.ok(handler.includes('admin_roles'));
  assert.ok(handler.includes('r.role_key IN'));
  assert.ok(js.includes('isSuperAdmin'));
  assert.ok(js.includes("connectRequest('add_group_members'"));
});
test('Voice notes use press-hold, slide cancel and lock interactions rather than tap-to-record', () => {
  const js = read('connect.js');
  assert.match(js, /pointerdown/);
  assert.match(js, /pointermove/);
  assert.match(js, /dx<-75/);
  assert.match(js, /dy<-70/);
  assert.ok(js.includes('playbackRate'));
  assert.doesNotMatch(js, /function startVoiceNote/);
});

test('Connect super-admin and member-invite policy is D1-owned', () => {
  const handler=read('src/handlers/connect.mjs'),migration=read('migrations/0027_prime_connect_d1_core.sql');
  assert.ok(handler.includes('admin_accounts'));
  assert.ok(handler.includes('create_invite'));
  assert.ok(handler.includes('allow_member_invites'));
  assert.ok(migration.includes('allow_member_invites'));
});
test('Connect advanced controls that have migrated are backed by D1 tables and Worker actions', () => {
  const js = read('connect.js');
  const handler = read('src/handlers/connect.mjs');
  const core = read('migrations/0027_prime_connect_d1_core.sql');
  const extra = read('migrations/0028_prime_connect_safety_and_collaboration.sql');
  assert.match(js, /function bindMessageLongPress/);
  for (const action of ['create_poll','poll_results','vote_poll','set_typing','list_typing','set_group_muted','create_invite','accept_invite','report_message','list_group_members','add_group_members','toggle_reaction','list_reactions','message_action','list_pins','shared_items','search_group_messages']) {
    assert.ok(handler.includes('action===\"'+action+'\"'), 'Missing D1 action: '+action);
  }
  for (const table of ['connect_group_message_pins','connect_group_polls','connect_group_poll_votes','connect_group_mutes','connect_typing_presence','connect_user_blocks','connect_message_hidden']) {
    assert.ok(core.includes('CREATE TABLE IF NOT EXISTS '+table+' (') || extra.includes('CREATE TABLE IF NOT EXISTS '+table+' ('), 'Missing D1 table: '+table);
  }
  assert.ok(js.includes('connectCreatePoll'));
  assert.ok(js.includes('connectRequest(\'create_poll\''));
});

test('Phase 10 moderation centre preserves report evidence and records moderator outcomes', () => {
  const js = read('connect.js');
  const admin = read('admin/admin.html');
  const api = read('api/admin.js');
  const migration = read('supabase/migrations/20261217194500_prime_connect_phase10_moderation_audit.sql');
  assert.match(js, /conversation_kind:active\?\.kind/);
  assert.match(js, /reported_content:String\(reportedContent\|\|''\)\.slice\(0,4000\)/);
  assert.match(admin, /label:'Moderation Centre'/);
  assert.match(admin, /resolution_note/);
  assert.match(admin, /Reported content:/);
  assert.match(api, /resolution_note/);
  assert.match(migration, /reviewed_at/);
  assert.match(migration, /resolution_note/);
  assert.match(migration, /connect_message_reports_reviewed_idx/);
});

test('Large Connect group member lists use bounded authenticated D1 pagination', () => {
  const source=read('connect.js'),handler=read('src/handlers/connect.mjs');
  assert.ok(source.includes("connectRequest('list_group_members'"));
  assert.ok(source.includes('Load more members'));
  assert.ok(handler.includes('Math.min(100,Number(body.limit)||60)'));
  assert.ok(handler.includes('LIMIT ? OFFSET ?'));
});
test('Connect keeps voice notes, attachment uploads, reports and browser back navigation wired', () => {
  const source = read('connect.js');
  assert.match(source, /new MediaRecorder/);
  assert.match(source, /async function uploadAttachment/);
  assert.match(source, /async function reportUser/);
  assert.match(source, /handleConnectPopState/);
});


test('Voice-note hold release during a pending microphone permission request cancels safely', () => {
  const source = read('connect.js');
  assert.match(source, /startVoiceRecording\(true\)/);
  assert.match(source, /else if\(holdStarted&&voicePermissionPending\)voiceLockReleasePending=true/);
  assert.match(source, /if\(requireHold&&\(!voicePointerHeld\|\|voiceLockReleasePending\)\)/);
  assert.match(source, /recordStream\.getTracks\(\)\.forEach\(track=>track\.stop\(\)\)/);
});

test('Community post media previews revoke prior object URLs before replacing or clearing them', () => {
  const source = read('community-redesign.js');
  assert.match(source, /if\(target\.dataset\.objectUrl\)\{URL\.revokeObjectURL\(target\.dataset\.objectUrl\);delete target\.dataset\.objectUrl\}/);
});

test('Connect private files use authenticated R2 access checks and short-lived read links', () => {
  const handler = read('src/handlers/r2-user-files.mjs');
  const worker = read('src/index.mjs');
  const client = read('connect.js');
  assert.match(handler, /canAccessConnectAttachment/);
  assert.ok(!handler.includes('connect_can_access_attachment'));
  assert.ok(!handler.includes('/rest/v1/rpc/'));
  assert.match(handler, /hmac\(secret, "read\|"/);
  assert.match(handler, /20 \* 1024 \* 1024/);
  assert.match(worker, /handleR2UserFiles/);
  assert.match(client, /X-Attachment-Path/);
  assert.doesNotMatch(client, /storage\.from\('connect-attachments'\)/);
});

test('New profile photos are uploaded to R2 and rendered through the Worker avatar route', () => {
  const handler = read('src/handlers/r2-user-files.mjs');
  const account = read('account.html');
  const profile = read('profile.html');
  const home = read('home.html');
  assert.match(handler, /avatars\//);
  assert.match(handler, /api\/avatar-upload/);
  assert.match(account, /fetch\('\/api\/avatar-upload'/);
  assert.match(profile, /blob:.*test\(raw\)/);
  assert.match(home, /blob:.*test\(v\)/);
});


test('Connect admin panel reads and updates group and moderation records through D1', () => {
  const adapter=read('api/admin-d1.js'),adminApi=read('api/admin.js'),migration=read('migrations/0027_prime_connect_d1_core.sql'),extra=read('migrations/0028_prime_connect_safety_and_collaboration.sql');
  assert.ok(adapter.includes('connect_groups:'));
  assert.ok(adapter.includes('connect_message_reports:'));
  assert.ok(adminApi.includes('connect_groups: { cols:'));
  assert.ok(adminApi.includes('connect_message_reports: { cols:'));
  assert.ok(migration.includes('CREATE TABLE IF NOT EXISTS connect_groups'));
  assert.ok(extra.includes('ALTER TABLE connect_message_reports ADD COLUMN resolution_note'));
});

test('Connect D1 supports group unread previews, message notifications and admin ownership', () => {
  const handler=read('src/handlers/connect.mjs'),adapter=read('api/admin-d1.js'),migration=read('migrations/0027_prime_connect_d1_core.sql');
  assert.ok(handler.includes('latest_body'));
  assert.ok(handler.includes('unread_count'));
  assert.ok(handler.includes('INSERT INTO notifications'));
  assert.ok(adapter.includes("INSERT INTO connect_group_members(group_id,user_id,role) VALUES(?,?,'owner')"));
  assert.ok(migration.includes('owner_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id)'));
});

test('Connect uses shared PRIME Auth and D1 Worker endpoints without creating a Supabase data client', () => {
  const client = read('connect.js');
  const worker = read('src/index.mjs');
  const handler = read('src/handlers/connect.mjs');
  assert.ok(client.includes('window.PrimeAuth?.client'));
  assert.ok(client.includes("fetch('/api/connect'"));
  assert.ok(!client.includes('ibuqvaqlkpcqqreybiec.supabase.co'));
  assert.ok(!client.includes('db.from('));
  assert.ok(!client.includes('db.rpc('));
  assert.ok(worker.includes('incomingUrl.pathname === "/api/connect"'));
  assert.ok(handler.includes('INSERT INTO connect_dm_conversations'));
  assert.ok(handler.includes('connect_group_members'));
  assert.ok(handler.includes('connect_user_blocks'));
});
