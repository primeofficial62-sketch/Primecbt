// Narrow D1 repository for the main administrator PIN record.
// Only admin_config is exposed here; arbitrary tables, filters and SQL are rejected.
const COLUMNS = new Set(['id','pin_hash','pin_length','pin_version','failed_attempts','locked_until','updated_at']);
const response = (data, status = 200) => ({
  data,
  res: { status, headers: new Headers({ 'content-type': 'application/json' }) }
});

async function adminPinD1(path, opts = {}, db) {
  const url = new URL(path, 'https://admin-pin.internal');
  if (url.pathname !== '/rest/v1/admin_config') return null;
  if (!db || typeof db.prepare !== 'function') {
    const error = new Error('Cloudflare D1 binding DB is unavailable.');
    error.status = 503;
    throw error;
  }
  const id = url.searchParams.get('id');
  if (id !== 'eq.1') {
    const error = new Error('Admin PIN configuration requires the singleton id=1.');
    error.status = 400;
    throw error;
  }
  for (const key of url.searchParams.keys()) {
    if (!['id','select','limit'].includes(key)) {
      const error = new Error('Unsupported admin PIN query parameter.');
      error.status = 400;
      throw error;
    }
  }
  const selected = (url.searchParams.get('select') || '*').split(',').map(x => x.trim());
  if (!selected.length || selected.some(x => x !== '*' && !COLUMNS.has(x))) {
    const error = new Error('Unsupported admin PIN select column.');
    error.status = 400;
    throw error;
  }
  const projection = selected.includes('*') ? '*' : selected.join(',');
  const method = String(opts.method || 'GET').toUpperCase();
  if (method === 'GET') {
    const result = await db.prepare('SELECT ' + projection + ' FROM admin_config WHERE id = 1 LIMIT 1').all();
    return response(result.results || []);
  }
  if (method === 'PATCH') {
    const row = opts.body;
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      const error = new Error('Admin PIN update must be an object.');
      error.status = 400;
      throw error;
    }
    const keys = Object.keys(row);
    if (!keys.length || keys.some(key => !COLUMNS.has(key) || key === 'id')) {
      const error = new Error('Unsupported admin PIN update field.');
      error.status = 400;
      throw error;
    }
    await db.prepare('UPDATE admin_config SET ' + keys.map(key => key + ' = ?').join(', ') + ' WHERE id = 1')
      .bind(...keys.map(key => row[key] === undefined ? null : row[key])).run();
    const result = await db.prepare('SELECT ' + projection + ' FROM admin_config WHERE id = 1 LIMIT 1').all();
    return response(result.results || []);
  }
  const error = new Error('Unsupported admin PIN database operation.');
  error.status = 405;
  throw error;
}

module.exports = { adminPinD1 };
