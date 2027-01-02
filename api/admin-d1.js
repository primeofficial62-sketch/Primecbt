// Typed Cloudflare D1 adapter for the Admin Panel control-plane tables.
// This deliberately does not emulate arbitrary PostgREST or permit arbitrary SQL.
const TABLES = Object.freeze({
  // Canonical institution-scoped academic directory. These names and columns
  // match migrations/0001 and 0009; legacy schools/colleges aliases are not
  // silently mapped because their old fields have different semantics.
  institutions: ['id','name','slug','status','institution_type','ownership','state','created_at','updated_at'],
  faculties: ['id','institution_id','name','slug','created_at','updated_at'],
  departments: ['id','institution_id','faculty_id','name','slug','created_at','updated_at'],
  programmes: ['id','institution_id','department_id','name','award','slug','status','created_at','updated_at'],
  academic_levels: ['id','institution_id','name','sort_order','created_at'],
  api_keys: ['id','label','key','provider','priority','enabled','uses','exhausted_until','last_error','last_used','created_at','updated_at'],
  courses: ['id','course_code','title','description','institution_id','department_id','credit_units','status','metadata_json','created_at','updated_at'],
  test_results: ['id','user_id','course_code','course_title','score','total_questions','created_at'],
  admin_config: ['id','pin_hash','pin_length','pin_version','failed_attempts','locked_until','updated_at'],
  admin_settings: ['key','value','updated_at'],
  student_profiles: ['auth_user_id','institution_id','faculty_id','department_id','programme_id','academic_level_id','matriculation_number','display_name','phone_number','avatar_url','verification_status','profile_status','metadata_json','created_at','updated_at','deleted_at'],
  student_course_selections: ['id','auth_user_id','course_id','selected_at'],
  student_enrollments: ['id','auth_user_id','institution_id','programme_id','academic_level_id','academic_session','status','enrolled_at','ended_at','metadata_json'],
  course_registrations: ['id','auth_user_id','course_id','academic_session','semester','status','registered_at'],
  subscriptions: ['id','auth_user_id','plan_code','status','starts_at','ends_at','source','external_reference','created_at','updated_at','metadata_json'],
  payment_transactions: ['id','auth_user_id','subscription_id','provider','provider_reference','amount_minor','currency','status','purpose','created_at','updated_at','metadata_json'],
  payment_verifications: ['id','transaction_id','verification_source','verification_status','verified_amount_minor','verified_currency','provider_payload_json','verified_at','created_at'],
  premium_entitlements: ['id','auth_user_id','entitlement_key','source_type','source_id','status','starts_at','ends_at','created_at','updated_at','metadata_json'],
  admin_accounts: ['auth_user_id','status','granted_by','created_at','updated_at'],
  admin_roles: ['id','role_key','label','created_at'],
  admin_permissions: ['id','permission_key','description'],
  admin_account_roles: ['auth_user_id','role_id','granted_by','granted_at'],
  admin_role_permissions: ['role_id','permission_id'],
  referral_codes: ['id','owner_auth_user_id','code','status','created_at'],
  referrals: ['id','referral_code_id','referrer_auth_user_id','referred_auth_user_id','status','registered_at','converted_at','created_at'],
  referral_clicks: ['id','referral_code_id','visitor_hash','first_clicked_at','last_clicked_at','click_count'],
  referral_rewards: ['id','referral_id','status','reward_type','reward_value','reward_points','approved_by_auth_user_id','approved_at','delivered_at','created_at','updated_at','metadata_json'],
  community_posts: ['id','author_auth_user_id','category','title','body','status','created_at','updated_at','deleted_at','metadata_json'],
  community_comments: ['id','post_id','author_auth_user_id','parent_comment_id','body','status','created_at','updated_at','deleted_at'],
  community_connections: ['requester_auth_user_id','recipient_auth_user_id','status','created_at','updated_at'],
  notifications: ['id','recipient_auth_user_id','notification_type','title','body','read_at','created_at','metadata_json'],
  study_plans: ['id','auth_user_id','title','status','starts_on','ends_on','created_at','updated_at','metadata_json'],
  study_plan_items: ['id','study_plan_id','title','scheduled_for','completed_at','sort_order','metadata_json'],
  app_settings: ['setting_key','setting_value_json','updated_by','updated_at'],
  audit_logs: ['id','actor_auth_user_id','action','resource_type','resource_id','outcome','request_id','details_json','created_at'],
  exam_attempts: ['id','auth_user_id','course_id','exam_type','status','question_order_json','score','total_questions','correct_count','started_at','submitted_at','graded_at','result_snapshot_json'],
  exam_answers: ['id','attempt_id','question_id','selected_answer','is_correct','answered_at','explanation_snapshot'],
  ai_usage_reservations: ['id','auth_user_id','feature_key','status','period_key','expires_at','created_at','settled_at','metadata_json'],
  ai_usage_events: ['id','reservation_id','auth_user_id','feature_key','outcome','units','created_at','metadata_json'],
  permanent_exam_attempts: ['id','auth_user_id','course_id','course_code','exam_mode','status','started_at','ended_at','duration_seconds','question_count','answered_count','correct_count','score_percent','submission_key','created_at'],
  permanent_exam_attempt_answers: ['id','attempt_id','question_id','question_position','selected_answer','correct_answer','is_correct','explanation','created_at'],
  practice_attempt_sessions: ['id','auth_user_id','course_id','course_code','exam_mode','status','snapshot_json','answers_json','started_at','expires_at','submitted_at','result_id','created_at'],
  admin_subadmins: ['id','user_id','email','permissions','status','pin_hash','pin_set_at','email_verified_at','failed_attempts','locked_until','session_version','created_at','updated_at'],
  admin_subadmin_invites: ['id','user_id','email','token_hash','permissions','otp_hash','otp_expires_at','otp_sent_at','otp_attempts','verified_at','expires_at','used_at','created_by','created_at'],
  admin_subadmin_activity: ['id','actor_user_id','actor_email','action','resource','resource_id','details','created_at'],
  app_flags: ['key','value','updated_at'],
  premium_unlimited_users: ['user_id','email','granted_at','granted_by'],
  premium_subscription_audit: ['id','actor_email','actor_role','action','target_user_id','target_email','previous_state','new_state','created_at'],
  course_syllabus_topics: ['id','course_id','title','description','sort_order','status','created_at','updated_at'],
  department_courses: ['id','institution','institution_key','department','department_key','level','level_key','semester','course_title','course_code','course_code_key','course_id','created_by','created_at'],
  learning_topics: ['id','department_course_id','title','description','sort_order','status','created_at','updated_at','published_at'],
  learning_lessons: ['id','topic_id','title','content','summary','estimated_minutes','sort_order','status','version','created_by','created_at','updated_at','published_at'],
  learning_question_drafts: ['id','lesson_id','department_course_id','course_id','question','options','correct_index','explanation','hint','difficulty','status','published_question_id','created_at','reviewed_at'],
  learning_progress: ['user_id','lesson_id','last_position','completed','last_opened_at','updated_at','completed_at'],
  learning_bookmarks: ['user_id','lesson_id','note','created_at'],
  student_department_courses: ['id','auth_user_id','department_course_id','created_at'],
  material_topics: ['id','material_id','course_id','topic_key','title','description','sort_order','status','source_type','created_at','updated_at'],
  connect_groups: ['id','name','description','course','visibility','cover_image_url','owner_id','is_active','allow_member_invites','send_messages_mode','attachments_mode','polls_mode','allow_mentions_all','disappearing_seconds','sort_order','created_at','updated_at'],
  connect_message_reports: ['id','reporter_id','reported_user_id','message_id','reason','status','created_at','group_id','conversation_kind','reported_content','reviewed_at','resolution_note'],
  quiz_challenges: ['id','title','course_id','question_count','duration_minutes','starts_at','difficulty','status','created_by','created_at','updated_at','published_at'],
  quiz_challenge_questions: ['id','challenge_id','question_id','position','created_at'],
  quiz_challenge_participants: ['id','challenge_id','user_id','status','joined_at','updated_at','last_seen_at'],
  quiz_challenge_attempts: ['id','challenge_id','user_id','status','started_at','deadline_at','submitted_at','question_order_json','option_orders_json','answers_json','score','total_questions','created_at','updated_at'],
  quiz_challenge_announcements: ['id','challenge_id','message','created_at'],
  quiz_challenge_notification_deliveries: ['challenge_id','user_id','event_key','created_at'],
  material_registry: ['id','course_id','title','storage_bucket','storage_key','content_type','size_bytes','source_etag','course_code_candidates_json','status','duplicate_of_id','source_system','created_at','updated_at'],
  prime_student_year_awards: ['award_year','status','scoring_weights_json','ranking_json','winner_user_id','winner_public','top10_public','approved_by','approved_at','published_at','created_at','updated_at'],
  prime_student_award_visibility: ['user_id','allow_public_recognition','updated_at'],
  prime_year_review_editions: ['review_year','status','admin_message','published_by','published_at','created_at','updated_at'],
  prime_year_review_snapshots: ['id','review_year','user_id','payload_json','viewed_at','dismissed_at','created_at'],
  prime_year_review_admin_audit: ['id','actor','action','target_year','details_json','created_at'],
  user_primary_roles: ['user_id','primary_role','approved_by','approved_at','updated_at'],
  staff_role_applications: ['id','user_id','requested_role','school_id','department','staff_id','verification_document_url','reason','applicant_name','applicant_email','applicant_student_id','requested_course_ids_json','requested_course_names_json','status','review_note','reviewed_by','reviewed_at','notification_sent_at','notification_error','created_at','updated_at'],
  staff_course_assignments: ['user_id','department_course_id','role','assigned_by','created_at'],
  email_prefs: ['user_id','opted_out','welcomed','last_seen','updated_at'],
  material_reading_progress: ['id','user_id','material_id','material_title','course','progress_percent','total_pages','completed_at','last_opened_at','updated_at'],
  lesson_reading_progress: ['id','user_id','lesson_id','last_position','completed','updated_at'],
  connect_campus_posts: ['id','title','body','full_content','application_steps_json','application_steps','application_url','image_url','category','created_by','audience_scope','school_id','source_tag','content_tags_json','content_tags','is_published','source_url','application_deadline','opportunity_status','source_verified','attachment_url','attachment_name','attachment_type','attachment_size','is_pinned','employer_name','job_location','job_state','job_type','job_work_mode','job_industry','job_qualifications','job_experience','salary_range','eligibility_text','offer_business_name','offer_discount','offer_valid_until','offer_terms','offer_status','moderation_status','moderation_note','created_at','updated_at'],
  community_news_sync_runs: ['id','started_at','finished_at','status','sources_checked','registered_sources','collected','inserted','skipped','failed_sources_json','failed_sources','error_message'],
  materials: ['id','course_id','title','course','category','material_type','file_url','page_count','size_bytes','file_hash','content_fingerprint','drive_file_id','source_url','file_type','duplicate_flag','duplicate_candidates','storage_bucket','storage_key','content_type','source_etag','course_code_candidates_json','status','source_system','duplicate_of_id','created_at','updated_at'],
  achievements: ['id','title','slug','description','icon','metric','threshold','sort_order','created_at','updated_at'],
  discussion_posts: ['id','author_id','course','title','body','is_pinned','created_at','updated_at'],
  discussion_replies: ['id','post_id','author_id','body','created_at'],
  connect_live_classes: ['id','title','description','course','instructor','instructor_id','cover_image_url','transcript_text','starts_at','ends_at','meeting_url','replay_url','status','created_at','updated_at'],
  connect_campus_events: ['id','title','description','event_type','starts_at','ends_at','venue','image_url','registration_url','audience_scope','school_id','source_tag','content_tags','is_published','created_at','updated_at'],
  community_categories: ['id','slug','name','content_type','sort_order','is_active','created_at','updated_at'],
  community_opportunity_sources: ['id','name','website_url','feed_url','source_type','category','is_active','check_interval_minutes','verification_status','verified_at','last_checked_at','last_http_status','last_items_found','last_success_at','last_error','created_at','updated_at'],
  community_rejected_items: ['id','title','source_name','source_url','rejection_reason','status','review_category','review_note','reviewed_by','reviewed_at','created_at'],
  support_tickets: ['id','user_id','subject','email','message','status','created_at','updated_at','resolved_at'],
  reviews: ['id','user_name','user_email','category','rating','message','status','created_at'],
  pro_packages: ['id','code','name','price_kobo','original_price_kobo','months','sort_order','active','benefits','created_at','updated_at'],
  pro_waitlist: ['user_id','email','created_at','notified_at','metadata_json'],
  premium_admin_audit: ['id','actor_email','actor_role','action','category','target_type','target_id','previous_state','new_state','created_at'],
  daily_checkins: ['id','auth_user_id','checkin_date','points_awarded','created_at'],
  daily_checkin_reward_awards: ['id','user_id','reward_period','reward_title','notes','status','created_by','created_at','delivered_at'],
  growth_admin_audit: ['id','actor_email','actor_role','action','target_type','target_id','previous_state','new_state','created_at'],
  site_settings: ['id','maintenance_mode','message','allowed_emails','updated_at'],
  admin_storage_usage_history: ['id','database_name','measured_bytes','measurement_source','measured_at','metadata_json']
});
const JSON_COLUMNS = Object.freeze({
  admin_settings: ['value'],
  admin_subadmins: ['permissions'],
  admin_subadmin_invites: ['permissions'],
  admin_subadmin_activity: ['details'],
  app_flags: ['value'],
  premium_subscription_audit: ['previous_state', 'new_state'],
  learning_question_drafts: ['options'],
  student_profiles: ['metadata_json'],
  student_enrollments: ['metadata_json'],
  subscriptions: ['metadata_json'],
  payment_transactions: ['metadata_json'],
  payment_verifications: ['provider_payload_json'],
  premium_entitlements: ['metadata_json'],
  referral_rewards: ['metadata_json'],
  community_posts: ['metadata_json'],
  notifications: ['metadata_json'],
  study_plans: ['metadata_json'],
  study_plan_items: ['metadata_json'],
  app_settings: ['setting_value_json'],
  audit_logs: ['details_json'],
  exam_attempts: ['question_order_json', 'result_snapshot_json'],
  ai_usage_reservations: ['metadata_json'],
  ai_usage_events: ['metadata_json'],
  practice_attempt_sessions: ['snapshot_json', 'answers_json'],
  quiz_challenge_attempts: ['question_order_json', 'option_orders_json', 'answers_json'],
  material_registry: ['course_code_candidates_json', 'duplicate_candidates'],
  prime_student_year_awards: ['scoring_weights_json', 'ranking_json'],
  prime_year_review_snapshots: ['payload_json'],
  prime_year_review_admin_audit: ['details_json'],
  staff_role_applications: ['requested_course_ids_json', 'requested_course_names_json'],
  connect_campus_posts: ['application_steps_json', 'content_tags_json', 'application_steps', 'content_tags'],
  community_news_sync_runs: ['failed_sources_json', 'failed_sources'],
  materials: ['duplicate_candidates'],
  connect_campus_events: ['content_tags'],
  community_opportunity_sources: [],
  site_settings: ['allowed_emails'],
  pro_packages: ['benefits'],
  pro_waitlist: ['metadata_json'],
  premium_admin_audit: ['previous_state', 'new_state'],
  growth_admin_audit: ['previous_state', 'new_state']
});
const CONFLICT_KEYS = Object.freeze({
  institutions: ['id'], faculties: ['id'], departments: ['id'], programmes: ['id'], academic_levels: ['id'],
  api_keys: ['id'], courses: ['id'],
  admin_config: ['id'], admin_settings: ['key'], admin_subadmins: ['user_id'],
  admin_subadmin_invites: ['id'], admin_subadmin_activity: ['id'],
  app_flags: ['key'], premium_unlimited_users: ['user_id'], premium_subscription_audit: ['id'],
  course_syllabus_topics: ['id'], department_courses: ['id'], learning_topics: ['id'], learning_lessons: ['id'],
  learning_question_drafts: ['id'], student_profiles: ['auth_user_id'], student_course_selections: ['id'], student_enrollments: ['id'], course_registrations: ['id'], subscriptions: ['id'], payment_transactions: ['id'], payment_verifications: ['id'], premium_entitlements: ['id'], admin_accounts: ['auth_user_id'], admin_roles: ['id'], admin_permissions: ['id'], admin_account_roles: ['auth_user_id','role_id'], admin_role_permissions: ['role_id','permission_id'], referral_codes: ['id'], referrals: ['id'], referral_clicks: ['id'], referral_rewards: ['id'], community_posts: ['id'], community_comments: ['id'], community_connections: ['requester_auth_user_id','recipient_auth_user_id'], notifications: ['id'], study_plans: ['id'], study_plan_items: ['id'], app_settings: ['setting_key'], audit_logs: ['id'], exam_attempts: ['id'], exam_answers: ['id'], ai_usage_reservations: ['id'], ai_usage_events: ['id'], permanent_exam_attempts: ['id'], permanent_exam_attempt_answers: ['id'], practice_attempt_sessions: ['id'], learning_progress: ['user_id','lesson_id'], learning_bookmarks: ['user_id','lesson_id'], student_department_courses: ['id'], material_topics: ['id'], connect_groups: ['id'], connect_message_reports: ['id'], quiz_challenges: ['id'], quiz_challenge_questions: ['id'], quiz_challenge_participants: ['id'], quiz_challenge_attempts: ['id'], quiz_challenge_announcements: ['id'], quiz_challenge_notification_deliveries: ['challenge_id','user_id','event_key'], admin_storage_usage_history: ['id'], material_registry: ['id'], prime_student_year_awards: ['award_year'], prime_student_award_visibility: ['user_id'], prime_year_review_editions: ['review_year'], prime_year_review_snapshots: ['id'], prime_year_review_admin_audit: ['id'], user_primary_roles: ['user_id'], staff_role_applications: ['id'], staff_course_assignments: ['user_id','department_course_id'], email_prefs: ['user_id'], material_reading_progress: ['id'], lesson_reading_progress: ['id'], connect_campus_posts: ['id'], community_news_sync_runs: ['id'], materials: ['id'], achievements: ['id'], discussion_posts: ['id'], discussion_replies: ['id'], connect_live_classes: ['id'], connect_campus_events: ['id'], community_categories: ['id'], community_opportunity_sources: ['id'], community_rejected_items: ['id'], support_tickets: ['id'], reviews: ['id'], pro_packages: ['id'], pro_waitlist: ['user_id'], premium_admin_audit: ['id'], daily_checkins: ['id'], daily_checkin_reward_awards: ['id'], growth_admin_audit: ['id'], site_settings: ['id']
});
const IDENT = /^[a-z_][a-z0-9_]*$/;
function fail(message, status = 400) { const e = new Error(message); e.status = status; throw e; }
function parseFilter(value) {
  if (value.startsWith('eq.')) { const raw = value.slice(3); return { op: '=', value: raw === 'true' ? 1 : raw === 'false' ? 0 : raw }; }
  if (value.startsWith('lt.')) return { op: '<', value: value.slice(3) };
  if (value.startsWith('lte.')) return { op: '<=', value: value.slice(4) };
  if (value.startsWith('gt.')) return { op: '>', value: value.slice(3) };
  if (value.startsWith('gte.')) return { op: '>=', value: value.slice(4) };
  if (value.startsWith('ilike.')) return { op: 'LIKE', value: value.slice(6).replace(/\*/g, '%') };
  if (value === 'is.null') return { op: 'IS NULL' };
  if (value === 'not.is.null') return { op: 'IS NOT NULL' };
  if (value.startsWith('in.(') && value.endsWith(')')) {
    const values = value.slice(4, -1).split(',').map(v => v.replace(/^"(.*)"$/, '$1'));
    if (!values.length || values.length > 100) fail('Invalid D1 filter.');
    return { op: 'IN', values };
  }
  fail('Unsupported D1 filter operator.');
}
function whereClause(params, columns) {
  const clauses = [], values = [];
  for (const [key, raw] of params.entries()) {
    if (['select','order','limit','offset','on_conflict'].includes(key)) continue;
    if (key === 'or') {
      const alternatives = raw.replace(/^\(|\)$/g, '').split(',');
      if (!alternatives.length || alternatives.length > 12) fail('Invalid D1 OR filter.');
      const parts = [];
      for (const item of alternatives) {
        const m = item.match(/^([a-z_]+)\.(is\.null|not\.is\.null|eq\..+|lt\..+|lte\..+|gt\..+|gte\..+|ilike\..+)$/);
        if (!m || !columns.includes(m[1])) fail('Unsupported D1 OR filter.');
        const f = parseFilter(m[2]);
        if (f.op === 'IS NULL' || f.op === 'IS NOT NULL') parts.push(m[1] + ' ' + f.op);
        else { parts.push(m[1] + ' ' + f.op + ' ?'); values.push(f.value); }
      }
      clauses.push('(' + parts.join(' OR ') + ')');
      continue;
    }
    if (!columns.includes(key)) fail('Unsupported D1 filter column: ' + key);
    const f = parseFilter(raw);
    if (f.op === 'IS NULL' || f.op === 'IS NOT NULL') clauses.push(key + ' ' + f.op);
    else if (f.op === 'IN') { clauses.push(key + ' IN (' + f.values.map(() => '?').join(',') + ')'); values.push(...f.values); }
    else { clauses.push(key + ' ' + f.op + ' ?'); values.push(f.value); }
  }
  return { sql: clauses.length ? ' WHERE ' + clauses.join(' AND ') : '', values };
}
function normalizeRow(table, row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) fail('Expected a D1 row object.');
  const allowed = TABLES[table];
  const normalized = { ...row };
  if (table === 'app_settings') {
    if (Object.prototype.hasOwnProperty.call(normalized, 'id')) {
      if (Object.prototype.hasOwnProperty.call(normalized, 'setting_key')) fail('Supply either id or setting_key, not both.');
      normalized.setting_key = normalized.id;
      delete normalized.id;
    }
    if (Object.prototype.hasOwnProperty.call(normalized, 'value')) {
      if (Object.prototype.hasOwnProperty.call(normalized, 'setting_value_json')) fail('Supply either value or setting_value_json, not both.');
      const value = normalized.value;
      if (typeof value === 'string') {
        try { JSON.parse(value); normalized.setting_value_json = value; }
        catch { normalized.setting_value_json = JSON.stringify(value); }
      } else normalized.setting_value_json = value;
      delete normalized.value;
    }
  }
  if (table === 'materials') {
    if (!normalized.id) normalized.id = crypto.randomUUID();
    let storageKey = String(normalized.storage_key || '').trim();
    if (!storageKey && normalized.file_url) {
      try {
        const materialUrl = new URL(String(normalized.file_url), 'https://prime-cbt.name.ng');
        if (materialUrl.pathname.startsWith('/api/material-pdf/')) storageKey = decodeURIComponent(materialUrl.pathname.slice('/api/material-pdf/'.length));
      } catch (_) { /* invalid file URL is rejected below */ }
    }
    if (!storageKey || !storageKey.startsWith('course-materials/') || storageKey.includes('..')) fail('Material metadata must point to an existing R2 course-material object.');
    normalized.storage_key = storageKey;
    normalized.storage_bucket = 'prime-cbt-pdfs';
    normalized.content_type = normalized.content_type || (String(normalized.file_type || '').toLowerCase() === 'pdf' ? 'application/pdf' : 'application/octet-stream');
    normalized.status = normalized.status || 'pending_review';
    normalized.source_system = 'cloudflare_r2';
    if (normalized.size_bytes != null) normalized.size_bytes = Math.max(0, Number(normalized.size_bytes) || 0);
  }
  if (table === 'courses' && !normalized.id) normalized.id = crypto.randomUUID();
  if (table === 'courses' && Object.prototype.hasOwnProperty.call(normalized, 'code')) {
    if (Object.prototype.hasOwnProperty.call(normalized, 'course_code')) fail('Supply either code or course_code, not both.');
    normalized.course_code = normalized.code;
    delete normalized.code;
  }
  const jsonAliases = {
    quiz_challenge_attempts: { question_order: 'question_order_json', option_orders: 'option_orders_json', answers: 'answers_json' },
    staff_role_applications: { requested_course_ids: 'requested_course_ids_json', requested_course_names: 'requested_course_names_json' },
    connect_campus_posts: { application_steps: 'application_steps_json', content_tags: 'content_tags_json' }
  }[table] || {};
  for (const [alias, column] of Object.entries(jsonAliases)) {
    if (Object.prototype.hasOwnProperty.call(normalized, alias)) {
      if (Object.prototype.hasOwnProperty.call(normalized, column)) fail('Supply either ' + alias + ' or ' + column + ', not both.');
      normalized[column] = normalized[alias];
      delete normalized[alias];
    }
  }
  for (const key of (JSON_COLUMNS[table] || [])) if (Object.prototype.hasOwnProperty.call(normalized, key) && typeof normalized[key] === 'string') { try { JSON.parse(normalized[key]); } catch { normalized[key] = JSON.stringify(normalized[key]); } }
  const keys = Object.keys(normalized);
  if (!keys.length || keys.some(k => !allowed.includes(k))) fail('Unsupported D1 write column.');
  return normalized;
}
function decodeRows(table, data) {
  const jsonColumns = JSON_COLUMNS[table] || [];
  return (data || []).map(row => {
    const out = { ...row };
    for (const key of jsonColumns) if (typeof out[key] === 'string') { try { out[key] = JSON.parse(out[key]); } catch { /* preserve malformed legacy values for diagnosis */ } }
    if (table === 'quiz_challenge_attempts') {
      out.question_order = out.question_order_json || [];
      out.option_orders = out.option_orders_json || {};
      out.answers = out.answers_json || {};
    }
    if (table === 'courses' && out.course_code != null) out.code = out.course_code;
    if (table === 'app_settings') {
      if (out.setting_key != null) out.id = out.setting_key;
      if (Object.prototype.hasOwnProperty.call(out, 'setting_value_json')) out.value = out.setting_value_json;
    }
    return out;
  });
}
function bindValue(value) { return value === undefined ? null : typeof value === 'object' && value !== null ? JSON.stringify(value) : value; }
function response(data, status = 200, extraHeaders = {}) {
  return { data, res: { status, headers: new Headers(Object.assign({ 'content-type': 'application/json' }, extraHeaders)) } };
}
async function rows(db, sql, values = []) {
  const result = await db.prepare(sql).bind(...values).all();
  return result.results || [];
}
async function execute(db, sql, values = []) {
  return db.prepare(sql).bind(...values).run();
}
async function createD1Notifications(opts, db) {
  const method = String((opts && opts.method) || 'GET').toUpperCase();
  if (method !== 'POST') fail('D1 notifications only support POST from the Admin API.', 405);
  const input = Array.isArray(opts.body) ? opts.body : [opts.body];
  if (!input.length || input.length > 500) fail('Invalid D1 notification batch.');
  const saved = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('Expected a notification object.');
    const recipient = String(raw.recipient_auth_user_id || raw.user_id || '').trim();
    const title = String(raw.title || '').trim();
    const body = String(raw.body || raw.message || '').trim();
    const type = String(raw.notification_type || raw.type || 'system').trim();
    if (!recipient || recipient.length > 200 || !title || title.length > 240 || body.length > 4000 || !/^[a-z0-9_-]{1,40}$/i.test(type)) {
      fail('Notification recipient, title, body or type is invalid.');
    }
    const id = String(raw.id || crypto.randomUUID());
    const readAt = raw.read_at || (raw.is_read ? new Date().toISOString() : null);
    const metadata = Object.assign({}, raw.metadata_json && typeof raw.metadata_json === 'object' ? raw.metadata_json : {}, {
      action_url: typeof raw.action_url === 'string' ? raw.action_url.slice(0, 500) : null,
      send_email: false
    });
    const inserted = await execute(db,
      'INSERT INTO notifications (id, recipient_auth_user_id, notification_type, title, body, read_at, metadata_json) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
      [id, recipient, type, title, body, readAt, JSON.stringify(metadata)]
    );
    if (Number(inserted && inserted.meta && inserted.meta.changes || 0) > 0) {
      saved.push({ id, user_id: recipient, title, body, type, is_read: Boolean(readAt), send_email: false, action_url: metadata.action_url });
    }
  }
  return response(saved, 201);
}

async function adminD1(path, opts, db) {
  if (!db || typeof db.prepare !== 'function') fail('Cloudflare D1 binding DB is unavailable.', 503);
  const url = new URL(path, 'https://d1.internal');
  if (url.pathname === '/rest/v1/notifications' && String((opts && opts.method) || 'GET').toUpperCase() === 'POST') return createD1Notifications(opts || {}, db);
  const match = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
  if (!match || !Object.prototype.hasOwnProperty.call(TABLES, match[1])) return null;
  const table = match[1], storageTable = table === 'learning_progress' ? 'learning_lesson_progress' : table === 'materials' ? 'material_registry' : table, columns = TABLES[table], method = String((opts && opts.method) || 'GET').toUpperCase();
  const params = url.searchParams;
  if (table === 'courses') {
    if (params.has('code')) { params.set('course_code', params.get('code')); params.delete('code'); }
    if (params.has('or')) params.set('or', params.get('or').replace(/(^|,)code\./g, '$1course_code.'));
  }
  if (table === 'app_settings') {
    if (params.has('id')) { params.set('setting_key', params.get('id')); params.delete('id'); }
    if (params.has('select')) params.set('select', params.get('select').split(',').map((field) => ({ id: 'setting_key', value: 'setting_value_json' }[field.trim()] || field.trim())).join(','));
    if (params.has('order')) params.set('order', params.get('order').replace(/(^|,)id(?=\.|,|$)/g, '$1setting_key'));
    if (params.has('on_conflict')) params.set('on_conflict', params.get('on_conflict').split(',').map((field) => field === 'id' ? 'setting_key' : field).join(','));
  }
  const where = whereClause(params, columns);
  const select = (params.get('select') || '*').split(',').map(s => s.trim());
  if (select.some(c => c !== '*' && !(table === 'courses' && c === 'code') && !columns.includes(c))) fail('Unsupported D1 select column.');
  const selected = select.includes('*') ? (table === 'courses' ? '*, course_code AS code' : '*')
    : select.map(c => table === 'courses' && c === 'code' ? 'course_code AS code' : c).join(',');
  const order = params.get('order');
  let orderSql = '';
  if (order) {
    const terms = order.split(',');
    if (!terms.length || terms.length > 5) fail('Unsupported D1 order clause.');
    const parsed = terms.map(term => {
      const m = term.match(/^([a-z_]+)(?:\.(asc|desc))?(?:\.(nullsfirst|nullslast))?$/i);
      const column = table === 'courses' && m && m[1] === 'code' ? 'course_code' : m && m[1];
      if (!m || !columns.includes(column)) fail('Unsupported D1 order clause.');
      return column + ' ' + String(m[2] || 'asc').toUpperCase() + (m[3] ? ' NULLS ' + (m[3].toLowerCase() === 'nullsfirst' ? 'FIRST' : 'LAST') : '');
    });
    orderSql = ' ORDER BY ' + parsed.join(', ');
  }
  const limitRaw = params.get('limit');
  const limit = limitRaw == null ? null : Number(limitRaw);
  if (limit != null && (!Number.isInteger(limit) || limit < 0 || limit > 5000)) fail('Invalid D1 limit.');
  const offsetRaw = params.get('offset');
  const offset = offsetRaw == null ? 0 : Number(offsetRaw);
  if (!Number.isInteger(offset) || offset < 0 || offset > 1000000) fail('Invalid D1 offset.');
  const limitSql = limit == null ? (offset ? ' LIMIT -1' : '') : ' LIMIT ' + limit;
  const pageSql = method === 'GET' ? limitSql + (offset ? ' OFFSET ' + offset : '') : limitSql;
  if (table === 'test_results' && method !== 'GET') fail('D1 exam results are read-only through the Admin catalogue.', 405);
  if (method === 'GET') {
    const data = decodeRows(table, await rows(db, 'SELECT ' + selected + ' FROM ' + storageTable + where.sql + orderSql + pageSql, where.values));
    const countRow = await db.prepare('SELECT COUNT(*) AS total FROM ' + storageTable + where.sql).bind(...where.values).first();
    const total = Number(countRow && countRow.total || 0);
    const range = data.length ? '0-' + (data.length - 1) + '/' + total : '*/' + total;
    return response(data, 200, { 'content-range': range });
  }
  if (method === 'POST') {
    const input = Array.isArray(opts.body) ? opts.body : [opts.body];
    if (!input.length || input.length > 500) fail('Invalid D1 insert batch.');
    const saved = [];
    for (const raw of input) {
      const row = normalizeRow(table, raw);
      if (table === 'connect_groups') {
        if (!row.id) row.id = crypto.randomUUID();
        if (!row.owner_id) {
          const owner = await db.prepare("SELECT auth_user_id FROM admin_accounts WHERE status='active' ORDER BY created_at LIMIT 1").first();
          if (!owner?.auth_user_id) fail('An active D1 administrator is required to create a Connect group.', 409);
          await execute(db, "INSERT INTO student_profiles(auth_user_id,display_name) VALUES(?, 'PRIME CBT Administrator') ON CONFLICT(auth_user_id) DO NOTHING", [owner.auth_user_id]);
          row.owner_id = owner.auth_user_id;
        }
      }
      const keys = Object.keys(row);
      const conflictParam = params.get('on_conflict');
      const conflict = conflictParam ? conflictParam.split(',') : CONFLICT_KEYS[table];
      if (conflict.some(k => !columns.includes(k))) fail('Unsupported D1 conflict key.');
      const placeholders = keys.map(() => '?').join(',');
      const updateKeys = keys.filter(k => !conflict.includes(k));
      const upsert = (opts.headers && /resolution=merge-duplicates/i.test(String(opts.headers.Prefer || opts.headers.prefer || '')));
      let sql = 'INSERT INTO ' + storageTable + ' (' + keys.join(',') + ') VALUES (' + placeholders + ')';
      if (upsert && updateKeys.length) sql += ' ON CONFLICT (' + conflict.join(',') + ') DO UPDATE SET ' + updateKeys.map(k => k + '=excluded.' + k).join(',');
      else if (upsert) sql += ' ON CONFLICT (' + conflict.join(',') + ') DO NOTHING';
      else sql += ' ON CONFLICT DO NOTHING';
      await execute(db, sql, keys.map(k => bindValue(row[k])));
      if (table === 'connect_groups' && row.id && row.owner_id) {
        await execute(db, "INSERT INTO connect_group_members(group_id,user_id,role) VALUES(?,?,'owner') ON CONFLICT(group_id,user_id) DO NOTHING", [row.id, row.owner_id]);
      }
      const keyValues = conflict.map(k => row[k]);
      if (keyValues.every(v => v !== undefined)) {
        const found = await rows(db, 'SELECT * FROM ' + storageTable + ' WHERE ' + conflict.map(k => k + '=?').join(' AND ') + ' LIMIT 1', keyValues);
        if (found[0]) saved.push(...decodeRows(table, [found[0]]));
      }
    }
    return response(saved, 201);
  }
  if (method === 'PATCH') {
    const row = normalizeRow(table, opts.body), keys = Object.keys(row);
    if (!where.sql) fail('D1 updates require an explicit filter.');
    await execute(db, 'UPDATE ' + storageTable + ' SET ' + keys.map(k => k + '=?').join(',') + where.sql, [...keys.map(k => row[k] === undefined ? null : typeof row[k] === 'object' && row[k] !== null ? JSON.stringify(row[k]) : row[k]), ...where.values]);
    return response(decodeRows(table, await rows(db, 'SELECT ' + selected + ' FROM ' + storageTable + where.sql + orderSql + limitSql, where.values)));
  }
  if (method === 'DELETE') {
    if (!where.sql) fail('D1 deletes require an explicit filter.');
    const before = await rows(db, 'SELECT ' + selected + ' FROM ' + storageTable + where.sql + limitSql, where.values);
    await execute(db, 'DELETE FROM ' + storageTable + where.sql + limitSql, where.values);
    return response(decodeRows(table, before));
  }
  fail('Unsupported D1 Admin API method: ' + method, 405);
}
module.exports = { adminD1, TABLES };
