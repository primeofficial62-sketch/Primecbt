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
  assert.match(html, /connect\.js\?v=20261224-connect-discover-2/);
  assert.match(html, /connect\.css\?v=/);
});

test('Connect client code parses and implements the people, group and DM views', () => {
  const source = read('connect.js');
  assert.doesNotThrow(() => new Function(source));
  for (const marker of ['prime_community_student_directory','connect_groups','connect_group_messages','from(\'messages\')','connectUserSearch','connectChatView']) {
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
  assert.ok(admin.includes("key:'cover_image_url',label:'Group icon',type:'image_upload'"));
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
  for (const marker of ['connect-attachments','connectFileToken','signedAttachment','MediaRecorder','reply_to_id','connect_group_message_reactions','connect_message_reactions','connect_group_message_reads','delivered_at','read_at']) {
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

test('Connect group invitation, moderation and notifications are integrated with the existing admin/Home systems', () => {
  const js = read('connect.js');
  const admin = read('admin/admin.html');
  const api = read('api/admin.js');
  const notify = read('supabase/migrations/20261217191000_prime_connect_moderation_and_group_notifications.sql');
  assert.match(js,/connect_accept_group_invite/);
  assert.match(js,/connect_group_invites/);
  assert.match(js,/connect_user_blocks/);
  assert.match(admin,/id:'connectreports'/);
  assert.match(api,/connect_message_reports: \{ cols:/);
  assert.match(api,/Only the main administrator can review Connect reports/);
  assert.match(notify,/public\.notifications/);
});

test('Connect group invite links survive the tab switch and login redirect', () => {
  const js = read('connect.js');
  assert.match(js,/params\.set\('tab','connect'\)/);
  assert.match(js,/location\.search\)\)/);
  assert.match(js,/connect_accept_group_invite/);
});

test('Connect chat has in-conversation search and WhatsApp-style group unread previews', () => {
  const html = read('community.html');
  const js = read('connect.js');
  assert.ok(html.includes('id="connectChatSearchToggle"'));
  assert.ok(html.includes('id="connectChatSearchInput"'));
  assert.match(js,/function filterChatMessages/);
  assert.match(js,/connect_group_message_reads/);
  assert.match(js,/groupMeta\.unread/);
  assert.match(js,/You: /);
});

test('Group member names and avatars are exposed only to members and group administrators', () => {
  const migration = read('supabase/migrations/20261217194000_prime_connect_group_member_profile_scope.sql');
  const js = read('connect.js');
  assert.match(migration,/connect_is_group_member\(p_group_id\) or public\.connect_is_group_admin\(p_group_id\)/);
  assert.match(migration,/revoke all on function public\.connect_group_member_profiles\(uuid\) from public,anon/);
  assert.match(js,/connect_group_member_profiles/);
});

test('Community header shows the approved PRIME CBT identity and has no plus button', () => {
  const html = read('community.html');
  assert.match(html, /community-brand-copy[\s\S]*?<h1>PRIME CBT<\/h1>[\s\S]*?<p>Student community<\/p>/);
  assert.doesNotMatch(html, /connectDirectoryOpen|>＋</);
  assert.match(html, /prime-cbt-app-icon\.svg/);
});
test('Connect Super Admin is server-enforced and can manage groups across the directory', () => {
  const migration = read('supabase/migrations/20261218160000_prime_connect_super_admin_group_management.sql');
  assert.match(migration, /auth\.users/);
  assert.match(migration, /imodumicheal519@gmail\.com/);
  assert.match(migration, /connect_add_group_members/);
  assert.match(migration, /connect_public_invite_preview/);
  assert.match(migration, /connect_is_group_admin/);
  const js = read('connect.js');
  assert.match(js, /connect_is_super_admin/);
  assert.match(js, /connect_add_group_members/);
  assert.match(js, /confirm\('Join /);
});
test('Connect invite URLs have server-rendered group previews', () => {
  const worker = read('src/index.mjs');
  const js = read('connect.js');
  assert.match(worker, /community-invite/);
  assert.match(worker, /og:title/);
  assert.match(worker, /og:description/);
  assert.match(worker, /connect_public_invite_preview/);
  assert.match(js, /community-invite\//);
});
test('Voice notes use press-hold, slide cancel and lock interactions rather than tap-to-record', () => {
  const js = read('connect.js');
  assert.match(js, /pointerdown/);
  assert.match(js, /pointermove/);
  assert.match(js, /dx<-75/);
  assert.match(js, /dy<-70/);
  assert.match(js, /audio\.playbackRate/);
  assert.doesNotMatch(js, /function startVoiceNote/);
});

test('Super Admin identity is explicitly registered and member invite permissions are enforced', () => {
  const registry = read('supabase/migrations/20261218163000_prime_connect_super_admin_account_registry.sql');
  const inviteSettings = read('supabase/migrations/20261218162000_prime_connect_member_invite_settings.sql');
  assert.match(registry,/connect_super_admins/);
  assert.match(registry,/imodumicheal519@gmail\.com/);
  assert.match(registry,/revoke all on public\.connect_super_admins from anon,authenticated/);
  assert.match(inviteSettings,/allow_member_invites/);
  assert.match(inviteSettings,/connect_is_group_member/);
});


test('Connect advanced messaging uses long-press actions and persistent server-side controls', () => {
  const js = read('connect.js');
  const html = read('community.html');
  const advanced = read('supabase/migrations/20261218170000_prime_connect_advanced_messaging_controls.sql');
  const followup = read('supabase/migrations/20261218171000_prime_connect_group_mutes_and_media_metadata.sql');
  assert.match(js, /function bindMessageLongPress/);
  for (const marker of ['deleteMe','forwardMessage','togglePin','connect_group_message_pins','connect_group_polls','connect_vote_group_poll','connect_get_group_poll_results','connect_group_typing','connect_set_group_typing','connect_dm_typing','connect_set_dm_typing','loadDmTyping','connect_group_mutes','connect_set_group_muted','connect_message_hidden','connectTopSearch','connectSharedItems','connectGroupSearchInput','searchGroupMessages']) {
    assert.ok(js.includes(marker) || html.includes(marker), 'Missing advanced Connect feature: ' + marker);
  }
  for (const marker of ['connect_group_message_pins','connect_message_hidden','connect_group_polls','connect_group_poll_votes','connect_guard_group_message','connect_notify_group_mentions','connect_set_group_typing','connect_group_message_expiry']) {
    assert.ok(advanced.includes(marker), 'Missing database migration feature: ' + marker);
  }
  for (const marker of ['connect_group_mutes','connect_set_group_muted','attachment_size','connect_group_poll_votes','connect_group_covers_group_admin_upload']) {
    assert.ok(followup.includes(marker), 'Missing follow-up migration feature: ' + marker);
  }
  assert.ok(html.includes('id="connectMuteGroup"'));
  assert.ok(html.includes('id="connectPinnedBanner"'));
  assert.ok(html.includes('id="connectTypingIndicator"'));
  assert.ok(html.includes('id="connectMentionSuggestions"'));
  assert.ok(html.includes('id="connectCreatePoll"'));
  assert.ok(html.includes('nav.js?v=20270101-navigation-auth-fix-v3'));
});

test('Community and Connect preserve the approved identity and navy and emerald design', () => {
  const html = read('community.html');
  const communityCss = read('community.css');
  const connectCss = read('connect.css');
  assert.match(html, /community\.css\?v=20261224-community-post-modal-hidden-7/);
  assert.match(html, /nav\.js\?v=20270101-navigation-auth-fix-v3/);
  assert.match(communityCss, /--community-bg:#070D1C/);
  assert.match(communityCss, /--community-accent:#31D3A2/);
  assert.match(connectCss, /#00B98E/);
  assert.match(html, /<h1>PRIME CBT<\/h1>[\s\S]*?<p>Student community<\/p>/);
  assert.doesNotMatch(html, /connectDirectoryOpen|>＋</);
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

test('Large group member lists are loaded through a bounded authenticated page RPC', () => {
  const source = read('connect.js');
  const migration = read('supabase/migrations/20261218200000_prime_community_tech_category_and_member_pagination.sql');
  assert.match(source, /connect_group_member_profiles_page/);
  assert.match(source, /p_limit:60,p_offset:groupMembersOffset/);
  assert.match(source, /Load more members/);
  assert.ok(migration.includes('greatest(1,least(coalesce(p_limit,60),100))'));
  assert.ok(migration.includes('connect_is_group_member(p_group_id)'));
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


test('Connect uses shared PRIME Auth and D1 Worker endpoints without creating a Supabase data client', () => {
  const client = read('connect.js');
  const worker = read('src/index.mjs');
  const handler = read('src/handlers/connect.mjs');
  assert.ok(client.includes('window.PrimeAuth?.client'));
  assert.ok(client.includes("fetch('/api/connect'"));
  assert.ok(!client.includes('ibuqvaqlkpcqqreybiec.supabase.co'));
  assert.ok(worker.includes('incomingUrl.pathname === "/api/connect"'));
  assert.ok(handler.includes('INSERT INTO connect_dm_conversations'));
  assert.ok(handler.includes('connect_group_members'));
  assert.ok(handler.includes('connect_user_blocks'));
});
