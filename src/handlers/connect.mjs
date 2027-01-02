// PRIME Connect API. D1 owns all Connect data; Supabase Auth is identity-only.
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const AUTH_URL="https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY="sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
async function authenticate(request,env){
 const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
 if(!token)throw new HttpError(401,"Sign in to use Connect.");
 const url=String(env.SUPABASE_AUTH_URL||AUTH_URL).replace(/\/$/,"");
 if(url!==AUTH_URL)throw new HttpError(503,"Authentication is not configured for the active PRIME CBT project.");
 const key=String(env.SUPABASE_AUTH_PUBLISHABLE_KEY||AUTH_KEY);
 const response=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:"Bearer "+token},signal:AbortSignal.timeout(8000)});
 const user=await response.json().catch(()=>null);
 if(!response.ok||!user?.id)throw new HttpError(401,"Your session has expired. Please sign in again.");
 return user;
}
const uuid=()=>crypto.randomUUID();
const sha256Hex=async value=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))).map(x=>x.toString(16).padStart(2,"0")).join("");
const validId=v=>/^[0-9a-f-]{36}$/i.test(String(v||""));
export async function getPublicConnectInvitePreview(db, token) {
 const value=String(token||"");
 if(!/^[a-f0-9]{64}$/i.test(value))return null;
 const tokenHash=await sha256Hex(value);
 return db.prepare(`SELECT g.name,substr(COALESCE(g.description,''),1,240) AS description,COALESCE(g.cover_image_url,'') AS image
  FROM connect_group_invites i JOIN connect_groups g ON g.id=i.group_id
  WHERE i.token_hash=? AND i.revoked_at IS NULL AND g.is_active=1
   AND (i.expires_at IS NULL OR i.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   AND (i.max_uses IS NULL OR i.use_count<i.max_uses)
  LIMIT 1`).bind(tokenHash).first();
}

async function isMember(db,groupId,userId){
 return !!(await db.prepare("SELECT 1 FROM connect_group_members WHERE group_id=? AND user_id=?").bind(groupId,userId).first());
}
export async function canAccessConnectAttachment(db,userId,path){
 const m=String(path||"").match(/^(group|dm)\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/[A-Za-z0-9._-]{1,180}$/i);
 if(!m)return false;
 const [,kind,a,b]=m;
 if(kind==="group"){
  const member=await db.prepare("SELECT 1 FROM connect_group_members WHERE group_id=? AND user_id=?").bind(a,userId).first();if(member)return true;
  const admin=await db.prepare("SELECT 1 FROM admin_accounts aa JOIN admin_account_roles ar ON ar.auth_user_id=aa.auth_user_id JOIN admin_roles r ON r.id=ar.role_id WHERE aa.auth_user_id=? AND aa.status='active' AND r.role_key IN ('super_admin','owner','main_admin') LIMIT 1").bind(userId).first();return !!admin;
 }
 const [lo,hi]=[a.toLowerCase(),b.toLowerCase()].sort();
 return lo!==hi && !!(await db.prepare("SELECT 1 FROM connect_dm_conversations WHERE id=? AND user_a=? AND user_b=?").bind((await db.prepare("SELECT id FROM connect_dm_conversations WHERE user_a=? AND user_b=?").bind(lo,hi).first())?.id||"",lo,hi).first()) &&
  (userId===lo||userId===hi);
}
async function ensureProfile(db,user){
 await db.prepare("INSERT INTO student_profiles(auth_user_id,display_name,avatar_url) VALUES(?,?,?) ON CONFLICT(auth_user_id) DO NOTHING")
  .bind(user.id,String(user.user_metadata?.full_name||user.user_metadata?.name||user.email||"PRIME CBT Student").slice(0,120),user.user_metadata?.avatar_url||null).run();
 const p=await db.prepare("SELECT auth_user_id,profile_status FROM student_profiles WHERE auth_user_id=?").bind(user.id).first();
 if(!p||p.profile_status!=="active")throw new HttpError(403,"Your student account is not active.");
}
export async function handleConnect(request,env){
 if(!env.DB)return json({error:"Connect database is unavailable."},503);
 if(!["GET","POST"].includes(request.method))return json({error:"Method not allowed."},405);
 try{
  const user=await authenticate(request,env);await ensureProfile(env.DB,user);
  const body=request.method==="POST"?await request.json().catch(()=>({})):Object.fromEntries(new URL(request.url).searchParams);
  const action=String(body.action||"list_groups");
  const db=env.DB,uid=user.id;
  if(action==="connect_status"){
   const admin=await db.prepare("SELECT 1 FROM admin_accounts a JOIN admin_account_roles ar ON ar.auth_user_id=a.auth_user_id JOIN admin_roles r ON r.id=ar.role_id WHERE a.auth_user_id=? AND a.status='active' AND r.role_key IN ('super_admin','owner') LIMIT 1").bind(uid).first();
   return json({can_access:true,is_super_admin:!!admin});
  }
  if(action==="list_dms"){
   const rows=await db.prepare(`SELECT c.id AS conversation_id,CASE WHEN c.user_a=? THEN c.user_b ELSE c.user_a END AS other_user_id,m.id,m.sender_id,m.body AS content,m.attachment_path AS attachment_url,m.created_at,m.read_at,(SELECT COUNT(*) FROM connect_dm_messages unread WHERE unread.conversation_id=c.id AND unread.sender_id<>? AND unread.read_at IS NULL) AS unread_count FROM connect_dm_conversations c JOIN connect_dm_messages m ON m.conversation_id=c.id AND m.id=(SELECT x.id FROM connect_dm_messages x WHERE x.conversation_id=c.id AND x.deleted_at IS NULL ORDER BY x.created_at DESC LIMIT 1) WHERE c.user_a=? OR c.user_b=? ORDER BY m.created_at DESC LIMIT 300`).bind(uid,uid,uid,uid).all();
   return json({data:rows.results||[]});
  }
  if(action==="profiles"){
   const ids=Array.isArray(body.user_ids)?[...new Set(body.user_ids.map(String).filter(validId))].slice(0,100):[];
   if(!ids.length)return json({data:[]});
   const placeholders=ids.map(()=>"?").join(",");
   const rows=await db.prepare("SELECT auth_user_id AS profile_id,COALESCE(display_name,'PRIME CBT Student') AS full_name,avatar_url FROM student_profiles WHERE profile_status='active' AND auth_user_id IN ("+placeholders+")").bind(...ids).all();
   return json({data:rows.results||[]});
  }
  if(action==="list_groups"){
   const rows=await db.prepare(`SELECT g.*,m.role AS member_role,(SELECT COUNT(*) FROM connect_group_members x WHERE x.group_id=g.id) AS member_count,(SELECT gm.body FROM connect_group_messages gm WHERE gm.group_id=g.id AND gm.deleted_at IS NULL ORDER BY gm.created_at DESC LIMIT 1) AS latest_body,(SELECT gm.author_id FROM connect_group_messages gm WHERE gm.group_id=g.id AND gm.deleted_at IS NULL ORDER BY gm.created_at DESC LIMIT 1) AS latest_author_id,(SELECT gm.created_at FROM connect_group_messages gm WHERE gm.group_id=g.id AND gm.deleted_at IS NULL ORDER BY gm.created_at DESC LIMIT 1) AS latest_created_at,(SELECT COUNT(*) FROM connect_group_messages gm LEFT JOIN connect_group_message_reads gr ON gr.message_id=gm.id AND gr.user_id=? WHERE gm.group_id=g.id AND gm.author_id<>? AND gm.deleted_at IS NULL AND gr.message_id IS NULL) AS unread_count FROM connect_groups g LEFT JOIN connect_group_members m ON m.group_id=g.id AND m.user_id=? WHERE g.is_active=1 AND (g.visibility='public' OR m.user_id IS NOT NULL OR g.owner_id=?) ORDER BY g.sort_order,g.created_at DESC LIMIT 100`).bind(uid,uid,uid,uid).all();
   return json({data:rows.results||[]});
  }
  if(action==="create_group"){
   const name=String(body.name||"").trim();if(name.length<2||name.length>90)throw new HttpError(400,"Group name must be 2–90 characters.");
   const id=uuid(),visibility=body.visibility==="public"?"public":"private";
   await db.batch([
    db.prepare("INSERT INTO connect_groups(id,name,description,course,visibility,owner_id) VALUES(?,?,?,?,?,?)").bind(id,name,String(body.description||"").slice(0,1000),String(body.course||"").slice(0,80),visibility,uid),
    db.prepare("INSERT INTO connect_group_members(group_id,user_id,role) VALUES(?,?,'owner')").bind(id,uid)
   ]);
   return json({data:{id,name,visibility,owner_id:uid}},201);
  }
  if(action==="join_group"){
   const id=String(body.group_id||"");if(!validId(id))throw new HttpError(400,"Invalid group.");
   const group=await db.prepare("SELECT id,visibility,is_active FROM connect_groups WHERE id=?").bind(id).first();
   if(!group||!group.is_active)throw new HttpError(404,"This group is unavailable.");
   const existing=await isMember(db,id,uid);
   if(!existing&&group.visibility!=="public")throw new HttpError(404,"This private group is unavailable.");
   if(!existing)await db.prepare("INSERT INTO connect_group_members(group_id,user_id) VALUES(?,?)").bind(id,uid).run();
   return json({ok:true});
  }
  if(action==="update_group"){
   const id=String(body.group_id||"");if(!validId(id))throw new HttpError(400,"Invalid group.");
   const member=await db.prepare("SELECT role FROM connect_group_members WHERE group_id=? AND user_id=?").bind(id,uid).first();if(!member||!["owner","admin","moderator"].includes(member.role))throw new HttpError(403,"Only group administrators can change these settings.");
   const allowed=["name","description","visibility","cover_image_url","allow_member_invites","send_messages_mode","attachments_mode","polls_mode","allow_mentions_all","disappearing_seconds"];
   const values={};for(const key of allowed)if(Object.prototype.hasOwnProperty.call(body,key))values[key]=body[key];
   if(values.name!==undefined){values.name=String(values.name).trim();if(values.name.length<2||values.name.length>90)throw new HttpError(400,"Group name must be 2–90 characters.");}
   if(values.visibility!==undefined&& !["public","private"].includes(values.visibility))throw new HttpError(400,"Invalid group visibility.");
   if(values.send_messages_mode!==undefined&&!["all","admins"].includes(values.send_messages_mode))throw new HttpError(400,"Invalid message permission.");
   if(values.attachments_mode!==undefined&&!["all","admins","none"].includes(values.attachments_mode))throw new HttpError(400,"Invalid attachment permission.");
   if(values.polls_mode!==undefined&&!["all","admins","none"].includes(values.polls_mode))throw new HttpError(400,"Invalid poll permission.");
   if(values.allow_member_invites!==undefined)values.allow_member_invites=values.allow_member_invites?1:0;
   if(values.allow_mentions_all!==undefined)values.allow_mentions_all=values.allow_mentions_all?1:0;
   if(values.disappearing_seconds!==undefined)values.disappearing_seconds=Math.max(0,Math.min(2592000,Number(values.disappearing_seconds)||0));
   const keys=Object.keys(values);if(!keys.length)throw new HttpError(400,"No group settings were supplied.");
   await db.prepare("UPDATE connect_groups SET "+keys.map(k=>k+"=?").join(",")+",updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(...keys.map(k=>values[k]),id).run();
   const updated=await db.prepare("SELECT * FROM connect_groups WHERE id=?").bind(id).first();return json({data:updated});
  }
  if(action==="leave_group"){
   const id=String(body.group_id||"");const member=await db.prepare("SELECT role FROM connect_group_members WHERE group_id=? AND user_id=?").bind(id,uid).first();if(!member)throw new HttpError(404,"Group membership not found.");if(member.role==="owner")throw new HttpError(403,"Transfer group ownership before leaving.");await db.prepare("DELETE FROM connect_group_members WHERE group_id=? AND user_id=?").bind(id,uid).run();return json({ok:true});
  }
  if(action==="list_group_messages"||action==="send_group_message"){
   const gid=String(body.group_id||"");if(!validId(gid))throw new HttpError(403,"Join this group to access its messages.");const membership=await db.prepare("SELECT role FROM connect_group_members WHERE group_id=? AND user_id=?").bind(gid,uid).first();if(!membership)throw new HttpError(403,"Join this group to access its messages.");const groupSettings=await db.prepare("SELECT send_messages_mode,attachments_mode FROM connect_groups WHERE id=? AND is_active=1").bind(gid).first();if(!groupSettings)throw new HttpError(404,"This group is unavailable.");
   if(action==="send_group_message"){
    const text=String(body.body||"").trim(),attachment=String(body.attachment_path||"");
    if(!text&&!attachment)throw new HttpError(400,"Write a message or attach a file.");
    if(text.length>10000)throw new HttpError(400,"Message is too long.");
    const elevated=["owner","admin","moderator"].includes(membership.role);if(groupSettings.send_messages_mode==="admins"&&!elevated)throw new HttpError(403,"Only group administrators can send messages.");if(attachment&&(groupSettings.attachments_mode==="none"||(groupSettings.attachments_mode==="admins"&&!elevated)))throw new HttpError(403,"Attachments are disabled for your role in this group.");
    if(attachment&&!await canAccessConnectAttachment(db,uid,attachment))throw new HttpError(403,"Attachment path is not authorized.");
    const mentions=Array.isArray(body.mentions)?[...new Set(body.mentions.map(String))].slice(0,100):[];if(mentions.includes("all")&&!elevated)throw new HttpError(403,"Only group administrators can mention everyone.");const id=uuid();await db.prepare("INSERT INTO connect_group_messages(id,group_id,author_id,body,attachment_path,attachment_name,attachment_type,attachment_size,reply_to_id,forwarded_from_id) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(id,gid,uid,text,attachment||null,String(body.attachment_name||"").slice(0,180)||null,String(body.attachment_type||"").slice(0,120)||null,Math.max(0,Number(body.attachment_size)||0)||null,body.reply_to_id||null,body.forwarded_from_id||null).run();if(mentions.includes("all")){await db.prepare("INSERT INTO notifications(id,recipient_auth_user_id,notification_type,title,body,metadata_json) SELECT lower(hex(randomblob(16))),gm.user_id,'connect_mention','You were mentioned in a group',? ,? FROM connect_group_members gm LEFT JOIN connect_group_mutes mute ON mute.group_id=gm.group_id AND mute.user_id=gm.user_id WHERE gm.group_id=? AND gm.user_id<>? AND mute.user_id IS NULL").bind(text.slice(0,240),JSON.stringify({group_id:gid,message_id:id}),gid,uid).run();}else if(mentions.length){const ids=mentions.filter(validId).filter(x=>x!==uid);if(ids.length){const marks=ids.map(()=>"?").join(",");await db.prepare("INSERT INTO notifications(id,recipient_auth_user_id,notification_type,title,body,metadata_json) SELECT lower(hex(randomblob(16))),user_id,'connect_mention','You were mentioned in a group',?,? FROM connect_group_members WHERE group_id=? AND user_id IN ("+marks+")").bind(text.slice(0,240),JSON.stringify({group_id:gid,message_id:id}),gid,...ids).run();}}
    return json({data:{id,group_id:gid,author_id:uid,body:text,attachment_path:attachment||null}},201);
   }
   await db.prepare("INSERT INTO connect_group_message_reads(message_id,user_id) SELECT id,? FROM connect_group_messages WHERE group_id=? AND author_id<>? AND deleted_at IS NULL ON CONFLICT(message_id,user_id) DO NOTHING").bind(uid,gid,uid).run();
   const rows=await db.prepare("SELECT m.id,m.group_id,m.author_id,m.body,m.attachment_path,m.attachment_name,m.attachment_type,m.attachment_size,m.reply_to_id,m.forwarded_from_id,m.poll_id,m.edited_at,m.created_at,(SELECT COUNT(*) FROM connect_group_message_reads r WHERE r.message_id=m.id) AS seen_count,p.question AS poll_question,p.options_json AS poll_options_json,p.multiple_allowed AS poll_multiple_allowed,p.anonymous AS poll_anonymous,p.closes_at AS poll_closes_at FROM connect_group_messages m LEFT JOIN connect_group_polls p ON p.id=m.poll_id WHERE m.group_id=? AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 100").bind(gid).all();
   return json({data:(rows.results||[]).reverse()});
  }
  if(action==="start_dm"){
   const other=String(body.other_user_id||"");if(!validId(other)||other===uid)throw new HttpError(400,"Invalid conversation participant.");
   const [a,b]=[uid,other].sort();const blocked=await db.prepare("SELECT 1 FROM connect_user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(uid,other,other,uid).first();if(blocked)throw new HttpError(403,"Private messaging is unavailable between these accounts.");
   await db.prepare("INSERT INTO connect_dm_conversations(id,user_a,user_b) VALUES(?,?,?) ON CONFLICT(user_a,user_b) DO NOTHING").bind(uuid(),a,b).run();
   const conversation=await db.prepare("SELECT id FROM connect_dm_conversations WHERE user_a=? AND user_b=?").bind(a,b).first();return json({data:conversation});
  }
  if(action==="create_poll"){
   const gid=String(body.group_id||"");if(!validId(gid)||!(await isMember(db,gid,uid)))throw new HttpError(403,"Join this group to create a poll.");
   const membership=await db.prepare("SELECT role FROM connect_group_members WHERE group_id=? AND user_id=?").bind(gid,uid).first();const settings=await db.prepare("SELECT polls_mode FROM connect_groups WHERE id=? AND is_active=1").bind(gid).first();const elevated=["owner","admin","moderator"].includes(membership.role);if(settings?.polls_mode==="none"||(settings?.polls_mode==="admins"&&!elevated))throw new HttpError(403,"Only group administrators can create polls.");
   const question=String(body.question||"").trim(),options=Array.isArray(body.options)?body.options.map(x=>String(x).trim()).filter(Boolean):[];if(question.length<3||question.length>500||options.length<2||options.length>10||options.some(x=>x.length>160))throw new HttpError(400,"Poll needs a question and 2–10 valid options.");
   const id=uuid(),closes=body.closes_at?new Date(body.closes_at):null;if(closes&&(!Number.isFinite(closes.getTime())||closes<=new Date()))throw new HttpError(400,"Poll closing time must be in the future.");
   await db.batch([db.prepare("INSERT INTO connect_group_polls(id,group_id,created_by,question,options_json,multiple_allowed,anonymous,closes_at) VALUES(?,?,?,?,?,?,?,?)").bind(id,gid,uid,question,JSON.stringify(options),body.multiple_allowed?1:0,body.anonymous?1:0,closes?.toISOString()||null),db.prepare("INSERT INTO connect_group_messages(id,group_id,author_id,body,poll_id) VALUES(?,?,?,?,?)").bind(uuid(),gid,uid,"[Poll] "+question,id)]);return json({data:{id,question,options}},201);
  }
  if(action==="poll_results"){
   const pollId=String(body.poll_id||"");const poll=await db.prepare("SELECT p.id,p.group_id,p.options_json,p.anonymous FROM connect_group_polls p WHERE p.id=?").bind(pollId).first();if(!poll||!(await isMember(db,poll.group_id,uid)))throw new HttpError(404,"Poll unavailable.");
   const counts=await db.prepare("SELECT option_index,COUNT(*) AS count FROM connect_group_poll_votes WHERE poll_id=? GROUP BY option_index").bind(pollId).all();const mine=await db.prepare("SELECT option_index FROM connect_group_poll_votes WHERE poll_id=? AND user_id=?").bind(pollId,uid).all();const total=await db.prepare("SELECT COUNT(DISTINCT user_id) AS total FROM connect_group_poll_votes WHERE poll_id=?").bind(pollId).first();return json({options:JSON.parse(poll.options_json),option_counts:counts.results||[],my_options:(mine.results||[]).map(x=>x.option_index),total_votes:Number(total?.total||0)});
  }
  if(action==="vote_poll"){
   const pollId=String(body.poll_id||"");const poll=await db.prepare("SELECT p.*,m.group_id FROM connect_group_polls p JOIN connect_group_messages m ON m.poll_id=p.id WHERE p.id=? LIMIT 1").bind(pollId).first();if(!poll||!(await isMember(db,poll.group_id,uid)))throw new HttpError(404,"Poll unavailable.");if(poll.closes_at&&new Date(poll.closes_at)<=new Date())throw new HttpError(403,"This poll is closed.");
   const options=JSON.parse(poll.options_json),chosen=Array.isArray(body.option_indices)?[...new Set(body.option_indices.map(Number))]:[];if(!chosen.length||chosen.some(x=>!Number.isInteger(x)||x<0||x>=options.length)||(!poll.multiple_allowed&&chosen.length!==1))throw new HttpError(400,"Choose valid poll options.");
   await db.prepare("DELETE FROM connect_group_poll_votes WHERE poll_id=? AND user_id=?").bind(pollId,uid).run();await db.batch(chosen.map(index=>db.prepare("INSERT INTO connect_group_poll_votes(poll_id,user_id,option_index) VALUES(?,?,?)").bind(pollId,uid,index)));return json({ok:true});
  }
  if(action==="create_invite"){
   const gid=String(body.group_id||"");if(!validId(gid)||!(await isMember(db,gid,uid)))throw new HttpError(403,"Group membership required.");const member=await db.prepare("SELECT role FROM connect_group_members WHERE group_id=? AND user_id=?").bind(gid,uid).first();const group=await db.prepare("SELECT allow_member_invites FROM connect_groups WHERE id=?").bind(gid).first();if(!["owner","admin","moderator"].includes(member.role)&&!group?.allow_member_invites)throw new HttpError(403,"You cannot create invitations for this group.");const token=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,"0")).join("");const days=Math.max(0,Math.min(365,Number(body.expires_in_days)||0));const expires=days?new Date(Date.now()+days*86400000).toISOString():null;await db.prepare("INSERT INTO connect_group_invites(id,group_id,token_hash,created_by,expires_at,max_uses) VALUES(?,?,?,?,?,?)").bind(uuid(),gid,await sha256Hex(token),uid,expires,body.max_uses?Math.max(1,Number(body.max_uses)):null).run();return json({token,expires_at:expires},201);
  }
  if(action==="revoke_invites"){
   const gid=String(body.group_id||"");const member=await db.prepare("SELECT role FROM connect_group_members WHERE group_id=? AND user_id=?").bind(gid,uid).first();if(!member||!["owner","admin","moderator"].includes(member.role))throw new HttpError(403,"Only group administrators can revoke invitations.");await db.prepare("UPDATE connect_group_invites SET revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE group_id=? AND revoked_at IS NULL").bind(gid).run();return json({ok:true});
  }
  if(action==="preview_invite"||action==="accept_invite"){
   const token=String(body.token||"");if(token.length<32||token.length>128)throw new HttpError(404,"Invitation is invalid or expired.");const invite=await db.prepare("SELECT i.id,i.group_id,i.expires_at,i.max_uses,i.use_count,i.revoked_at,g.name,g.description,g.is_active FROM connect_group_invites i JOIN connect_groups g ON g.id=i.group_id WHERE i.token_hash=?").bind(await sha256Hex(token)).first();if(!invite||invite.revoked_at||!invite.is_active||(invite.expires_at&&new Date(invite.expires_at)<=new Date())||(invite.max_uses!==null&&invite.use_count>=invite.max_uses))throw new HttpError(404,"Invitation is invalid or expired.");if(action==="preview_invite")return json({data:{group_id:invite.group_id,name:invite.name,description:invite.description}});await db.prepare("INSERT INTO connect_group_members(group_id,user_id) VALUES(?,?) ON CONFLICT(group_id,user_id) DO NOTHING").bind(invite.group_id,uid).run();await db.prepare("UPDATE connect_group_invites SET use_count=use_count+1 WHERE id=?").bind(invite.id).run();return json({ok:true,group_id:invite.group_id,name:invite.name});
  }
  if(action==="toggle_reaction"||action==="list_reactions"){
   const kind=body.conversation_kind==="dm"?"dm":"group",ids=Array.isArray(body.message_ids)?[...new Set(body.message_ids.map(String).filter(validId))].slice(0,100):[];const mid=String(body.message_id||"");
   if(kind==="group"){const gid=String(body.group_id||"");if(!(await isMember(db,gid,uid)))throw new HttpError(403,"Group membership required.");}
   else{const other=String(body.other_user_id||"");const [a,b]=[uid,other].sort();const convo=await db.prepare("SELECT id FROM connect_dm_conversations WHERE user_a=? AND user_b=?").bind(a,b).first();if(!convo)throw new HttpError(403,"Private conversation access denied.");}
   const table=kind==="group"?"connect_group_message_reactions":"connect_message_reactions";
   if(action==="toggle_reaction"){const emoji=String(body.emoji||"");if(!validId(mid)||!emoji||emoji.length>16)throw new HttpError(400,"Invalid reaction.");const messageTable=kind==="group"?"connect_group_messages":"connect_dm_messages";const message=kind==="group"?await db.prepare("SELECT id FROM "+messageTable+" WHERE id=? AND group_id=?").bind(mid,body.group_id).first():await db.prepare("SELECT id FROM connect_dm_messages WHERE id=? AND conversation_id=(SELECT id FROM connect_dm_conversations WHERE user_a=? AND user_b=?)").bind(mid,[uid,String(body.other_user_id)].sort()[0],[uid,String(body.other_user_id)].sort()[1]).first();if(!message)throw new HttpError(404,"Message unavailable.");const exists=await db.prepare("SELECT 1 FROM "+table+" WHERE message_id=? AND user_id=? AND emoji=?").bind(mid,uid,emoji).first();if(exists)await db.prepare("DELETE FROM "+table+" WHERE message_id=? AND user_id=? AND emoji=?").bind(mid,uid,emoji).run();else await db.prepare("INSERT INTO "+table+"(message_id,user_id,emoji) VALUES(?,?,?)").bind(mid,uid,emoji).run();return json({ok:true,active:!exists});}
   if(!ids.length)return json({data:[]});const placeholders=ids.map(()=>"?").join(",");const sql=kind==="group"?"SELECT r.message_id,r.user_id,r.emoji FROM connect_group_message_reactions r JOIN connect_group_messages m ON m.id=r.message_id WHERE m.group_id=? AND r.message_id IN ("+placeholders+")":"SELECT r.message_id,r.user_id,r.emoji FROM connect_message_reactions r JOIN connect_dm_messages m ON m.id=r.message_id JOIN connect_dm_conversations c ON c.id=m.conversation_id WHERE c.user_a=? AND c.user_b=? AND r.message_id IN ("+placeholders+")";const args=kind==="group"?[body.group_id,...ids]:[[uid,String(body.other_user_id)].sort()[0],[uid,String(body.other_user_id)].sort()[1],...ids];const rows=await db.prepare(sql).bind(...args).all();return json({data:rows.results||[]});
  }
  if(action==="message_action"){
   const kind=body.conversation_kind==="dm"?"dm":"group",operation=String(body.operation||""),mid=String(body.message_id||"");if(!validId(mid))throw new HttpError(400,"Invalid message.");
   if(operation==="hide"){await db.prepare("INSERT INTO connect_message_hidden(message_id,user_id,conversation_kind) VALUES(?,?,?) ON CONFLICT(message_id,user_id,conversation_kind) DO NOTHING").bind(mid,uid,kind).run();return json({ok:true});}
   if(kind==="group"){const gid=String(body.group_id||"");const member=await db.prepare("SELECT role FROM connect_group_members WHERE group_id=? AND user_id=?").bind(gid,uid).first();if(!member)throw new HttpError(403,"Group membership required.");const message=await db.prepare("SELECT author_id FROM connect_group_messages WHERE id=? AND group_id=?").bind(mid,gid).first();if(!message)throw new HttpError(404,"Message unavailable.");const elevated=["owner","admin","moderator"].includes(member.role);if(operation==="edit"&&message.author_id!==uid)throw new HttpError(403,"You can only edit your own messages.");if(operation==="delete"&&message.author_id!==uid&&!elevated)throw new HttpError(403,"You cannot delete this message.");if(operation==="edit"){const text=String(body.body||"").trim();if(!text||text.length>10000)throw new HttpError(400,"Message text is invalid.");await db.prepare("UPDATE connect_group_messages SET body=?,edited_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(text,mid).run();return json({ok:true});}if(operation==="delete"){await db.prepare("UPDATE connect_group_messages SET body='This message was deleted',attachment_path=NULL,attachment_name=NULL,attachment_type=NULL,attachment_size=NULL,deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(mid).run();return json({ok:true});}if(operation==="pin"||operation==="unpin"){if(!elevated)throw new HttpError(403,"Only group administrators can pin messages.");if(operation==="pin")await db.prepare("INSERT INTO connect_group_message_pins(group_id,message_id,pinned_by) VALUES(?,?,?) ON CONFLICT(group_id,message_id) DO NOTHING").bind(gid,mid,uid).run();else await db.prepare("DELETE FROM connect_group_message_pins WHERE group_id=? AND message_id=?").bind(gid,mid).run();return json({ok:true});}}
   else{const other=String(body.other_user_id||"");const [a,b]=[uid,other].sort();const convo=await db.prepare("SELECT id FROM connect_dm_conversations WHERE user_a=? AND user_b=?").bind(a,b).first();if(!convo)throw new HttpError(403,"Private conversation access denied.");const message=await db.prepare("SELECT sender_id FROM connect_dm_messages WHERE id=? AND conversation_id=?").bind(mid,convo.id).first();if(!message||message.sender_id!==uid)throw new HttpError(403,"You can only edit or delete your own private messages.");if(operation==="edit"){const text=String(body.body||"").trim();if(!text||text.length>10000)throw new HttpError(400,"Message text is invalid.");await db.prepare("UPDATE connect_dm_messages SET body=?,edited_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(text,mid).run();return json({ok:true});}if(operation==="delete"){await db.prepare("UPDATE connect_dm_messages SET body='This message was deleted',attachment_path=NULL,attachment_name=NULL,attachment_type=NULL,attachment_size=NULL,deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(mid).run();return json({ok:true});}}
   throw new HttpError(400,"Unsupported message action.");
  }
  if(action==="list_pins"){
   const gid=String(body.group_id||"");if(!(await isMember(db,gid,uid)))throw new HttpError(403,"Group membership required.");const rows=await db.prepare("SELECT p.message_id,p.pinned_by,p.pinned_at,m.body,m.attachment_name FROM connect_group_message_pins p JOIN connect_group_messages m ON m.id=p.message_id WHERE p.group_id=? ORDER BY p.pinned_at DESC LIMIT 50").bind(gid).all();return json({data:rows.results||[]});
  }
  if(action==="search_group_messages"){
   const gid=String(body.group_id||"");if(!(await isMember(db,gid,uid)))throw new HttpError(403,"Group membership required.");const q=String(body.query||"").trim().slice(0,100);if(q.length<2)return json({data:[]});const rows=await db.prepare("SELECT id,group_id,author_id,body,attachment_name,created_at FROM connect_group_messages WHERE group_id=? AND deleted_at IS NULL AND (body LIKE '%'||?||'%' OR attachment_name LIKE '%'||?||'%') ORDER BY created_at DESC LIMIT 35").bind(gid,q,q).all();return json({data:rows.results||[]});
  }
  if(action==="shared_items"){
   const gid=String(body.group_id||"");if(!(await isMember(db,gid,uid)))throw new HttpError(403,"Group membership required.");const rows=await db.prepare("SELECT id,body,attachment_path AS attachment_url,attachment_name,attachment_type,attachment_size,created_at FROM connect_group_messages WHERE group_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 300").bind(gid).all();return json({data:rows.results||[]});
  }
  if(action==="report_message"){
   const messageId=String(body.message_id||"");const reported=String(body.reported_user_id||"");const reason=String(body.reason||"").trim();if(!validId(messageId)||!validId(reported)||reported===uid||reason.length<3)throw new HttpError(400,"A message, student and reason are required.");
   const kind=body.conversation_kind==="dm"?"dm":"group";let groupId=null;if(kind==="group"){groupId=String(body.group_id||"");if(!validId(groupId)||!(await isMember(db,groupId,uid)))throw new HttpError(403,"Group membership required to report this message.");const message=await db.prepare("SELECT author_id FROM connect_group_messages WHERE id=? AND group_id=?").bind(messageId,groupId).first();if(!message||message.author_id!==reported)throw new HttpError(404,"Reported message was not found in this group.");}else{const other=String(body.other_user_id||"");const [a,b]=[uid,other].sort();const conversation=await db.prepare("SELECT id FROM connect_dm_conversations WHERE user_a=? AND user_b=?").bind(a,b).first();if(!conversation)throw new HttpError(403,"Private conversation access denied.");const message=await db.prepare("SELECT sender_id FROM connect_dm_messages WHERE id=? AND conversation_id=?").bind(messageId,conversation.id).first();if(!message||message.sender_id!==reported)throw new HttpError(404,"Reported message was not found in this conversation.");}const id=uuid();await db.prepare("INSERT INTO connect_message_reports(id,reporter_id,reported_user_id,message_id,reason,group_id,conversation_kind,reported_content) VALUES(?,?,?,?,?,?,?,?)").bind(id,uid,reported,messageId,reason.slice(0,1000),groupId,kind,String(body.reported_content||"").slice(0,4000)).run();
   return json({ok:true,report_id:id},201);
  }
  if(action==="can_message_user"){
   const other=String(body.other_user_id||"");if(!validId(other)||other===uid)throw new HttpError(400,"Invalid conversation participant.");
   const blocked=await db.prepare("SELECT 1 FROM connect_user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(uid,other,other,uid).first();
   return json({can_message:!blocked});
  }
  if(action==="list_dm_messages"||action==="send_dm_message"){
   const other=String(body.other_user_id||"");if(!validId(other)||other===uid)throw new HttpError(400,"Invalid conversation participant.");
   const [a,b]=[uid,other].sort();
   const blocked=await db.prepare("SELECT 1 FROM connect_user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(uid,other,other,uid).first();if(blocked)throw new HttpError(403,"Private messaging is unavailable between these accounts.");
   let conversation=await db.prepare("SELECT id FROM connect_dm_conversations WHERE user_a=? AND user_b=?").bind(a,b).first();
   if(!conversation&&action==="send_dm_message"){const id=uuid();await db.prepare("INSERT INTO connect_dm_conversations(id,user_a,user_b) VALUES(?,?,?)").bind(id,a,b).run();conversation={id};}
   if(!conversation)return json({data:[]});
   if(action==="send_dm_message"){
    const text=String(body.body||"").trim(),attachment=String(body.attachment_path||"");
    if(!text&&!attachment)throw new HttpError(400,"Write a message or attach a file.");
    if(attachment&&!await canAccessConnectAttachment(db,uid,attachment))throw new HttpError(403,"Attachment path is not authorized.");
    const id=uuid();await db.prepare("INSERT INTO connect_dm_messages(id,conversation_id,sender_id,body,attachment_path,attachment_name,attachment_type,attachment_size,forwarded_from_id) VALUES(?,?,?,?,?,?,?,?,?)").bind(id,conversation.id,uid,text,attachment||null,String(body.attachment_name||"").slice(0,180)||null,String(body.attachment_type||"").slice(0,120)||null,Math.max(0,Number(body.attachment_size)||0)||null,body.forwarded_from_id||null).run();
    await db.prepare("INSERT INTO notifications(id,recipient_auth_user_id,notification_type,title,body,metadata_json) VALUES(?,?,'connect_dm','New private message',?,?)").bind(uuid(),other,text.slice(0,240),JSON.stringify({conversation_id:conversation.id,message_id:id,sender_id:uid})).run();
    return json({data:{id,conversation_id:conversation.id,sender_id:uid,body:text,attachment_path:attachment||null}},201);
   }
   await db.prepare("UPDATE connect_dm_messages SET read_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE conversation_id=? AND sender_id<>? AND read_at IS NULL").bind(conversation.id,uid).run();
   const rows=await db.prepare("SELECT id,conversation_id,sender_id,body,attachment_path,attachment_name,attachment_type,attachment_size,forwarded_from_id,read_at,created_at FROM connect_dm_messages WHERE conversation_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100").bind(conversation.id).all();
   return json({data:(rows.results||[]).reverse()});
  }
  if(action==="get_presence_settings"||action==="set_presence_visibility"){
   if(action==="set_presence_visibility"){await db.prepare("INSERT INTO connect_presence_settings(user_id,show_online) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET show_online=excluded.show_online,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(uid,body.show_online===false?0:1).run();return json({ok:true});}const row=await db.prepare("SELECT show_online FROM connect_presence_settings WHERE user_id=?").bind(uid).first();return json({show_online:row?!!row.show_online:true});
  }
  if(action==="set_group_muted"){
   const gid=String(body.group_id||"");if(!(await isMember(db,gid,uid)))throw new HttpError(403,"Group membership required.");if(body.muted===false)await db.prepare("DELETE FROM connect_group_mutes WHERE group_id=? AND user_id=?").bind(gid,uid).run();else await db.prepare("INSERT INTO connect_group_mutes(group_id,user_id) VALUES(?,?) ON CONFLICT(group_id,user_id) DO NOTHING").bind(gid,uid).run();return json({ok:true});
  }
  if(action==="get_group_muted"){
   const gid=String(body.group_id||"");if(!(await isMember(db,gid,uid)))throw new HttpError(403,"Group membership required.");const row=await db.prepare("SELECT 1 FROM connect_group_mutes WHERE group_id=? AND user_id=?").bind(gid,uid).first();return json({muted:!!row});
  }
  if(action==="set_typing"||action==="list_typing"){
   const kind=body.scope_type==="dm"?"dm":"group",scope=String(body.scope_id||"");if(!validId(scope))throw new HttpError(400,"Invalid conversation.");
   if(kind==="group"&&!(await isMember(db,scope,uid)))throw new HttpError(403,"Group membership required.");
   if(kind==="dm"){const [a,b]=[uid,String(body.other_user_id||"")].sort();const convo=await db.prepare("SELECT id FROM connect_dm_conversations WHERE user_a=? AND user_b=?").bind(a,b).first();if(!convo||convo.id!==scope)throw new HttpError(403,"Private conversation access denied.");}
   if(action==="set_typing"){if(body.typing===false)await db.prepare("DELETE FROM connect_typing_presence WHERE scope_type=? AND scope_id=? AND user_id=?").bind(kind,scope,uid).run();else await db.prepare("INSERT INTO connect_typing_presence(scope_type,scope_id,user_id,expires_at) VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+5 seconds')) ON CONFLICT(scope_type,scope_id,user_id) DO UPDATE SET expires_at=excluded.expires_at").bind(kind,scope,uid).run();return json({ok:true});}
   const rows=await db.prepare("SELECT p.user_id,COALESCE(s.display_name,'Student') AS full_name FROM connect_typing_presence p LEFT JOIN student_profiles s ON s.auth_user_id=p.user_id WHERE p.scope_type=? AND p.scope_id=? AND p.user_id<>? AND p.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(kind,scope,uid).all();return json({data:rows.results||[]});
  }
  if(action==="list_group_members"){
   const gid=String(body.group_id||"");if(!(await isMember(db,gid,uid)))throw new HttpError(403,"Group membership required.");const limit=Math.max(1,Math.min(100,Number(body.limit)||60)),offset=Math.max(0,Number(body.offset)||0);const total=await db.prepare("SELECT COUNT(*) AS total FROM connect_group_members WHERE group_id=?").bind(gid).first();const rows=await db.prepare("SELECT m.user_id AS profile_id,m.role,COALESCE(s.display_name,'PRIME CBT Student') AS full_name,s.avatar_url FROM connect_group_members m LEFT JOIN student_profiles s ON s.auth_user_id=m.user_id WHERE m.group_id=? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,m.joined_at LIMIT ? OFFSET ?").bind(gid,limit,offset).all();return json({data:(rows.results||[]).map(x=>({...x,total_count:Number(total?.total||0)}))});
  }
  if(action==="add_group_members"){
   const gid=String(body.group_id||"");const member=await db.prepare("SELECT role FROM connect_group_members WHERE group_id=? AND user_id=?").bind(gid,uid).first();if(!member||!["owner","admin","moderator"].includes(member.role))throw new HttpError(403,"Only group administrators can add members.");const ids=Array.isArray(body.user_ids)?[...new Set(body.user_ids.map(String).filter(x=>validId(x)&&x!==uid))].slice(0,500):[];if(!ids.length)return json({added:0});const statements=ids.map(id=>db.prepare("INSERT INTO connect_group_members(group_id,user_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM student_profiles WHERE auth_user_id=? AND profile_status='active') ON CONFLICT(group_id,user_id) DO NOTHING").bind(gid,id,id));const results=await db.batch(statements);return json({added:results.reduce((n,x)=>n+(Number(x.meta?.changes)||0),0)});
  }
  if(action==="remove_group_member"){
   const gid=String(body.group_id||""),target=String(body.user_id||"");const actor=await db.prepare("SELECT role FROM connect_group_members WHERE group_id=? AND user_id=?").bind(gid,uid).first();const victim=await db.prepare("SELECT role FROM connect_group_members WHERE group_id=? AND user_id=?").bind(gid,target).first();if(!victim)throw new HttpError(404,"Group member not found.");if(target!==uid&&(!actor||!["owner","admin","moderator"].includes(actor.role)||(victim.role==="owner"&&actor.role!=="owner")||(victim.role==="admin"&&actor.role!=="owner")))throw new HttpError(403,"You cannot remove this group member.");if(victim.role==="owner")throw new HttpError(403,"Transfer group ownership before leaving.");await db.prepare("DELETE FROM connect_group_members WHERE group_id=? AND user_id=?").bind(gid,target).run();return json({ok:true});
  }
  if(action==="set_member_role"){
   const gid=String(body.group_id||""),target=String(body.user_id||""),role=body.role==="admin"?"admin":"member";const actor=await db.prepare("SELECT role FROM connect_group_members WHERE group_id=? AND user_id=?").bind(gid,uid).first();const victim=await db.prepare("SELECT role FROM connect_group_members WHERE group_id=? AND user_id=?").bind(gid,target).first();if(!actor||!victim||!["owner","admin"].includes(actor.role)||victim.role==="owner"||(victim.role==="admin"&&actor.role!=="owner"))throw new HttpError(403,"You cannot change this member's role.");await db.prepare("UPDATE connect_group_members SET role=? WHERE group_id=? AND user_id=?").bind(role,gid,target).run();return json({ok:true});
  }
  if(action==="block_user"){
   const target=String(body.user_id||"");if(!validId(target)||target===uid)throw new HttpError(400,"Invalid student.");await db.prepare("INSERT INTO connect_user_blocks(blocker_id,blocked_id) VALUES(?,?) ON CONFLICT(blocker_id,blocked_id) DO NOTHING").bind(uid,target).run();return json({ok:true});
  }
  if(action==="directory"){
   const q=String(body.query||"").trim().slice(0,80);
   const limit=Math.max(1,Math.min(200,Number(body.limit)||60)),offset=Math.max(0,Number(body.offset)||0);const total=await db.prepare("SELECT COUNT(*) AS total FROM student_profiles WHERE profile_status='active' AND auth_user_id<>? AND (?='' OR display_name LIKE '%'||?||'%')").bind(uid,q,q).first();const rows=await db.prepare("SELECT auth_user_id AS profile_id,COALESCE(display_name,'PRIME CBT Student') AS full_name,avatar_url FROM student_profiles WHERE profile_status='active' AND auth_user_id<>? AND (?='' OR display_name LIKE '%'||?||'%') ORDER BY display_name LIMIT ? OFFSET ?").bind(uid,q,q,limit,offset).all();
   return json({data:(rows.results||[]).map(x=>({...x,total_count:Number(total?.total||0)}))});
  }
  return json({error:"Unknown Connect action."},404);
 }catch(error){return json({error:error.message||"Connect request failed."},error.status||500);}
}
