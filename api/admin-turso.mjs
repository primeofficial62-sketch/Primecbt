const COURSE_COLUMNS = new Set(['id','code','course_code','title','description','status','institution_id','department_id','created_at','updated_at']);
const QUESTION_COLUMNS = new Set(['id','course_id','topic_id','subtopic_id','category_id','source_id','question_type','question','question_text','options','correct_index','correct_answer','explanation','marks','image_url','svg','hint','ai_generated','source_quote','source_material_id','generation_job_id','is_active','created_by','status','difficulty','created_at','updated_at']);
let cachedClient = null;
let cachedIdentity = '';

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}
function parseJson(value, fallback) {
  try { return value == null ? fallback : JSON.parse(value); } catch (_) { return fallback; }
}
function response(data, total, status = 200) {
  const length = Array.isArray(data) ? data.length : 0;
  const end = length ? length - 1 : 0;
  return { data, res: { headers: new Headers({ 'content-range': '0-' + end + '/' + Number(total || 0) }) }, status };
}
async function getClient(env) {
  const url = String(env.TURSO_DATABASE_URL || '');
  const authToken = String(env.TURSO_AUTH_TOKEN || '');
  if (!url.startsWith('libsql://') || !authToken) fail(503, 'Turso academic content is not configured for admin access.');
  const identity = url + '|' + authToken;
  if (!cachedClient || cachedIdentity !== identity) {
    const { createClient } = await import('@libsql/client/web');
    cachedClient = createClient({ url, authToken });
    cachedIdentity = identity;
  }
  return cachedClient;
}
function filterWhere(params, kind) {
  const allowed = kind === 'courses' ? COURSE_COLUMNS : QUESTION_COLUMNS;
  const clauses = [];
  const args = [];
  for (const [key, value] of params.entries()) {
    if (['select','limit','offset','order','or','and'].includes(key)) continue;
    const match = key.match(/^([a-z_]+)\.(eq|neq|ilike|is)$/i);
    if (!match || !allowed.has(match[1])) continue;
    const field = match[1];
    const column = field === 'code' ? 'course_code' : field === 'question' ? 'question_text' : field;
    const metadataField = kind === 'questions' && ['image_url','svg','hint','ai_generated','source_quote','source_material_id','generation_job_id','is_active','created_by'].includes(field);
    const sqlColumn = metadataField ? "json_extract(metadata_json, '$." + field + "')" : column;
    const op = match[2].toLowerCase();
    if (op === 'eq' || op === 'neq') {
      clauses.push(sqlColumn + (op === 'eq' ? ' = ?' : ' <> ?'));
      args.push(value === 'true' ? 1 : value === 'false' ? 0 : value);
    } else if (op === 'ilike') {
      clauses.push('lower(' + sqlColumn + ') LIKE lower(?)');
      args.push(String(value).replace(/^\\*/, '').replace(/\\*$/, '').replace(/\\*/g, '%'));
    } else if (op === 'is' && value === 'null') {
      clauses.push(sqlColumn + ' IS NULL');
    }
  }
  const search = params.get('or') || '';
  const terms = [...search.matchAll(/(title|code|question|question_text)\.ilike\.\*([^*]*)\*/g)];
  if (terms.length) {
    const searchClauses = terms.map(match => {
      const col = match[1] === 'code' ? 'course_code' : match[1] === 'question' ? 'question_text' : match[1];
      args.push('%' + match[2].toLowerCase() + '%');
      return 'lower(' + col + ') LIKE ?';
    });
    clauses.push('(' + searchClauses.join(' OR ') + ')');
  }
  return { sql: clauses.length ? ' WHERE ' + clauses.join(' AND ') : '', args };
}
function parseOrder(params, kind) {
  const order = params.get('order') || (kind === 'courses' ? 'title.asc' : 'created_at.desc');
  const [raw, direction] = order.split('.');
  const allowed = kind === 'courses' ? new Set(['title','course_code','code','created_at','updated_at']) : new Set(['created_at','updated_at','question_text','status']);
  const column = raw === 'code' ? 'course_code' : raw === 'question' ? 'question_text' : raw;
  if (!allowed.has(raw) && !allowed.has(column)) return kind === 'courses' ? 'title ASC' : 'created_at DESC';
  return column + (String(direction).toLowerCase() === 'desc' ? ' DESC' : ' ASC');
}
async function listCourses(db, params) {
  const where = filterWhere(params, 'courses');
  const count = await db.execute({ sql: 'SELECT COUNT(*) AS total FROM courses' + where.sql, args: where.args });
  const total = Number(count.rows?.[0]?.total || 0);
  const limit = Math.min(500, Math.max(1, Number(params.get('limit')) || 30));
  const offset = Math.max(0, Number(params.get('offset')) || 0);
  const result = await db.execute({
    sql: 'SELECT id, course_code AS code, title, description, status, institution_id, department_id, created_at, updated_at FROM courses' + where.sql + ' ORDER BY ' + parseOrder(params, 'courses') + ' LIMIT ? OFFSET ?',
    args: [...where.args, limit, offset]
  });
  return response(result.rows || [], total);
}
async function listQuestions(db, params) {
  const where = filterWhere(params, 'questions');
  const count = await db.execute({ sql: 'SELECT COUNT(*) AS total FROM questions' + where.sql, args: where.args });
  const total = Number(count.rows?.[0]?.total || 0);
  const limit = Math.min(500, Math.max(1, Number(params.get('limit')) || 30));
  const offset = Math.max(0, Number(params.get('offset')) || 0);
  const result = await db.execute({
    sql: `SELECT q.id,q.course_id,q.topic_id,q.subtopic_id,q.category_id,q.source_id,q.question_type,q.marks,q.question_text,q.correct_answer,q.explanation,q.status,q.difficulty,q.created_at,q.updated_at,q.metadata_json,
      (SELECT json_group_array(json_object('key',o.option_key,'text',o.option_text)) FROM (SELECT option_key,option_text FROM question_options WHERE question_id=q.id ORDER BY sort_order) o) AS options_json
      FROM questions q${where.sql.replace(/\b(course_id|id|question_text|status|difficulty|created_at|updated_at)\b/g,'q.$1')}
      ORDER BY q.${parseOrder(params,'questions').replace(/\b(created_at|updated_at|question_text|status)\b/g,'$1')} LIMIT ? OFFSET ?`,
    args: [...where.args, limit, offset]
  });
  const rows = (result.rows || []).map(row => {
    const options = parseJson(row.options_json, []);
    const meta = parseJson(row.metadata_json, {});
    const correct = String(row.correct_answer || '');
    let correctIndex = options.findIndex(option => String(option.key || '').toUpperCase() === correct.toUpperCase());
    if (correctIndex < 0) correctIndex = options.findIndex(option => String(option.text || '') === correct);
    return {
      id: row.id, course_id: row.course_id, topic_id:row.topic_id, subtopic_id:row.subtopic_id, category_id:row.category_id, source_id:row.source_id, question_type:row.question_type, marks:row.marks, question: row.question_text,
      options: options.map(option => option.text), correct_index: correctIndex < 0 ? 0 : correctIndex,
      explanation: row.explanation || '', image_url: meta.image_url || '',
      svg: meta.svg || '', hint: meta.hint || '', ai_generated: !!meta.ai_generated,
      source_quote: meta.source_quote || '', source_material_id:meta.source_material_id || null, generation_job_id:meta.generation_job_id || null, is_active:meta.is_active !== false, created_by:meta.created_by || null, status: row.status, difficulty: row.difficulty,
      created_at: row.created_at, updated_at: row.updated_at
    };
  });
  return response(rows, total);
}
function optionKey(index) { return String.fromCharCode(65 + index); }
async function writeCourse(db, method, params, body) {
  const id = String(params.get('id') || '').replace(/^eq\./, '') || String(body.id || '');
  if (method === 'POST') {
    if (!body.institution_id) fail(409, 'Courses are institution-scoped in Turso. Use the institution-aware academic content manager to create a course.');
    const code = String(body.code || body.course_code || '').trim().toUpperCase();
    const title = String(body.title || '').trim();
    if (!code || !title) fail(400, 'Course code and title are required.');
    const newId = id || crypto.randomUUID();
    await db.execute({ sql: 'INSERT INTO courses (id,institution_id,department_id,course_code,title,description,status) VALUES (?,?,?,?,?,?,?)', args: [newId,body.institution_id,body.department_id || null,code,title,body.description || null,body.status || 'active'] });
    return response([{ id:newId,code,title,description:body.description || null }],1,201);
  }
  if (!id) fail(400, 'A course ID is required.');
  if (method === 'PATCH') {
    const sets = [], args = [];
    if (body.institution_id != null) { sets.push('institution_id = ?'); args.push(String(body.institution_id)); }
    if (body.department_id !== undefined) { sets.push('department_id = ?'); args.push(body.department_id || null); }
    if (body.title != null) { sets.push('title = ?'); args.push(String(body.title).trim()); }
    if (body.code != null || body.course_code != null) { sets.push('course_code = ?'); args.push(String(body.code || body.course_code).trim().toUpperCase()); }
    if (body.description !== undefined) { sets.push('description = ?'); args.push(body.description || null); }
    if (body.status != null) { sets.push('status = ?'); args.push(body.status); }
    if (!sets.length) fail(400, 'Nothing to update.');
    sets.push("updated_at = datetime('now')");
    args.push(id);
    await db.execute({ sql: 'UPDATE courses SET ' + sets.join(',') + ' WHERE id = ?', args });
    const result = await db.execute({ sql:'SELECT id,course_code AS code,title,description,status,institution_id,department_id,created_at,updated_at FROM courses WHERE id=?',args:[id] });
    return response(result.rows || [], (result.rows || []).length);
  }
  if (method === 'DELETE') {
    const deps = await db.execute({ sql:'SELECT (SELECT COUNT(*) FROM questions WHERE course_id=?) + (SELECT COUNT(*) FROM course_offerings WHERE course_id=?) + (SELECT COUNT(*) FROM course_topics WHERE course_id=?) + (SELECT COUNT(*) FROM question_sets WHERE course_id=?) + (SELECT COUNT(*) FROM course_prerequisites WHERE course_id=? OR prerequisite_course_id=?) AS total',args:[id,id,id,id,id,id] });
    if (Number(deps.rows?.[0]?.total || 0) > 0) fail(409, 'This course has offerings or questions. Archive it instead of deleting it.');
    await db.execute({ sql:'DELETE FROM courses WHERE id=?',args:[id] });
    return response([],0);
  }
  fail(405, 'Unsupported course operation.');
}
async function writeQuestionBatch(db, rows) {
  if (!Array.isArray(rows) || !rows.length) return response([],0,201);
  if (rows.length > 200) fail(400, 'Save questions in batches of 200 or fewer.');
  const statements=[], saved=[];
  for (const row of rows) {
    const id = String(row.id || crypto.randomUUID());
    const question = String(row.question || row.question_text || '').trim();
    const courseId = String(row.course_id || '');
    const options = Array.isArray(row.options) ? row.options : [];
    if (!courseId || !question) fail(400, 'Every question needs a course and question text.');
    if (options.length < 2 || options.length > 6) fail(400, 'Every question needs between two and six answer options.');
    const correctIndex = Math.max(0,Math.min(options.length - 1,Number(row.correct_index) || 0));
    const meta = {
      image_url:row.image_url || '', svg:row.svg || '', hint:row.hint || '',
      ai_generated:!!row.ai_generated, source_quote:row.source_quote || '',
      source_material_id:row.source_material_id || null, generation_job_id:row.generation_job_id || null,
      is_active:row.is_active !== false, created_by:row.created_by || null
    };
    statements.push(db.prepare('INSERT INTO questions (id,course_id,topic_id,subtopic_id,category_id,source_id,question_type,question_text,correct_answer,explanation,difficulty,marks,status,metadata_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id,courseId,row.topic_id || null,row.subtopic_id || null,row.category_id || null,row.source_id || null,row.question_type || 'multiple_choice',question,optionKey(correctIndex),row.explanation || null,row.difficulty || null,Number(row.marks) || 1,row.status || 'published',JSON.stringify(meta)));
    options.forEach((value,index)=>{
      const label = value && typeof value === 'object' ? (value.text || value.option_text || '') : value;
      statements.push(db.prepare('INSERT INTO question_options (id,question_id,option_key,option_text,sort_order) VALUES (?,?,?,?,?)')
        .bind(crypto.randomUUID(),id,optionKey(index),String(label),index));
    });
    saved.push({id,course_id:courseId,question,options:options.map(value=>String(value && typeof value==='object'?(value.text||value.option_text||''):value)),correct_index:correctIndex,explanation:row.explanation || '',status:row.status || 'published'});
  }
  await db.batch(statements,'write');
  return response(saved,saved.length,201);
}
async function writeQuestion(db, method, params, body) {
  const id = String(params.get('id') || '').replace(/^eq\\./, '') || String(body.id || '');
  if (method === 'DELETE') {
    if (!id) fail(400, 'A question ID is required.');
    await db.execute({ sql:'DELETE FROM questions WHERE id=?', args:[id] });
    return response([],0);
  }
  if (method === 'POST') return writeQuestionBatch(db,[body]);
  if (method === 'PATCH') {
    if (!id) fail(400, 'A question ID is required.');
    const sets=[],args=[];
    if (body.question != null || body.question_text != null) { sets.push('question_text = ?'); args.push(String(body.question || body.question_text).trim()); }
    if (body.explanation !== undefined) { sets.push('explanation = ?'); args.push(body.explanation || null); }
    if (body.status != null) { sets.push('status = ?'); args.push(body.status); }
    if (body.difficulty != null) { sets.push('difficulty = ?'); args.push(body.difficulty); }
    for (const key of ['course_id','topic_id','subtopic_id','category_id','source_id','question_type','marks']) if (body[key] !== undefined) { sets.push(key + ' = ?'); args.push(body[key] == null ? null : body[key]); }
    const metadataKeys=['image_url','svg','hint','ai_generated','source_quote','source_material_id','generation_job_id','is_active','created_by'];
    if (metadataKeys.some(key=>body[key]!==undefined)) {
      const existing=await db.execute({sql:'SELECT metadata_json FROM questions WHERE id=?',args:[id]});
      const meta=parseJson(existing.rows?.[0]?.metadata_json,{});
      for (const key of metadataKeys) if (body[key] !== undefined) meta[key]=body[key];
      sets.push('metadata_json = ?'); args.push(JSON.stringify(meta));
    }
    const statements=[];
    if (body.options !== undefined || body.correct_index !== undefined) {
      const [existingOptions, existingQuestion] = await Promise.all([
        db.execute({sql:'SELECT option_key,option_text,sort_order FROM question_options WHERE question_id=? ORDER BY sort_order',args:[id]}),
        db.execute({sql:'SELECT correct_answer FROM questions WHERE id=?',args:[id]})
      ]);
      const oldOptions=existingOptions.rows||[];
      const options=Array.isArray(body.options)?body.options:oldOptions.map(row=>row.option_text);
      if (options.length < 2 || options.length > 6) fail(400, 'A question must have between two and six answer options.');
      const oldCorrect=String(existingQuestion.rows?.[0]?.correct_answer||'A');
      const priorIndex=Math.max(0,oldOptions.findIndex(row=>String(row.option_key)===oldCorrect));
      const correctIndex=body.correct_index==null?priorIndex:Math.max(0,Math.min(options.length-1,Number(body.correct_index)||0));
      sets.push('correct_answer = ?'); args.push(optionKey(correctIndex));
      statements.push(db.prepare('DELETE FROM question_options WHERE question_id=?').bind(id));
      options.forEach((value,index)=>{
        const label=value&&typeof value==='object'?(value.text||value.option_text||''):value;
        statements.push(db.prepare('INSERT INTO question_options (id,question_id,option_key,option_text,sort_order) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),id,optionKey(index),String(label),index));
      });
    }
    if (sets.length) {
      sets.push("updated_at = datetime('now')");
      args.push(id);
      statements.push(db.prepare('UPDATE questions SET '+sets.join(',')+' WHERE id=?').bind(...args));
    }
    if (statements.length) await db.batch(statements,'write');
    return response([],0);
  }
  fail(405, 'Unsupported question operation.');
}
export async function handleAdminTurso(path, opts, env) {
  const match = String(path || '').match(/^\/rest\/v1\/(courses|questions)(?:\?(.*))?$/);
  if (!match) return null;
  const table = match[1], params = new URLSearchParams(match[2] || '');
  const method = String(opts?.method || 'GET').toUpperCase();
  const body = opts?.body && typeof opts.body === 'object' ? opts.body : {};
  const db = await getClient(env);
  if (method === 'GET' || method === 'HEAD') return table === 'courses' ? listCourses(db,params) : listQuestions(db,params);
  if (table === 'questions' && method === 'POST' && Array.isArray(body)) return writeQuestionBatch(db,body);
  return table === 'courses' ? writeCourse(db,method,params,body) : writeQuestion(db,method,params,body);
}
