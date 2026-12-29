import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [adminHtml, adminApi] = await Promise.all([
  readFile(new URL('../admin/admin.html', import.meta.url), 'utf8'),
  readFile(new URL('../api/admin.js', import.meta.url), 'utf8')
]);

test('main admin Premium screen exposes a searchable, exportable Paystack ledger', () => {
  assert.match(adminHtml, /Payment activity/);
  assert.match(adminHtml, /pro_payments_list/);
  assert.match(adminHtml, /proPaymentFilter/);
  assert.match(adminHtml, /proPaymentSearch/);
  assert.match(adminHtml, /proPaymentsExport/);
  assert.match(adminHtml, /Refund records/);
  assert.match(adminHtml, /Webhook health/);
});

test('payment ledger is main-admin-only and does not expose raw gateway payloads', () => {
  assert.match(adminApi, /action === 'pro_payments_list'.*main administrator only/);
  assert.match(adminApi, /async pro_payments_list\(/);
  assert.match(adminApi, /select=id,user_id,reference,plan_code,months,amount_kobo,status,paid_at,created_at,receipt_no,package_name,email_sent_at,channel,currency,verified_at,expires_at,refunded_kobo,updated_at/);
  assert.doesNotMatch(adminApi.match(/async pro_payments_list\([\s\S]*?\n  },/)?.[0] || '', /select=.*raw/);
});

test('individual question-job retry refuses missing, non-R2 and non-failed sources', () => {
  const start = adminApi.indexOf('async retry_material_job(');
  const end = adminApi.indexOf('// The "Make questions" button', start);
  const handler = adminApi.slice(start, end);
  assert.match(handler, /job\.status!=='failed'/);
  assert.match(handler, /job\.job_kind!=='pdf'/);
  assert.match(handler, /isR2MaterialUrl\(m\.file_url\)/);
  assert.match(handler, /Restore or re-upload the PDF to Cloudflare R2/);
});

test('bulk retry only requeues failed PDF jobs backed by Cloudflare R2 files', () => {
  const start = adminApi.indexOf('async retry_material_index_jobs(');
  const end = adminApi.indexOf('async retry_material_job(', start);
  const handler = adminApi.slice(start, end);
  assert.match(handler, /questionJobsSkippedSource/);
  assert.match(handler, /processingJobsSkippedSource/);
  assert.match(handler, /pdfBankJobsSkippedSource/);
  assert.match(handler, /currentSignature/);
  assert.match(handler, /source_signature/);
  assert.match(handler, /sourceRows\.every\(function\(m\)\{return isPdfUrl\(m\.file_url\)&&isR2MaterialUrl\(m\.file_url\);\}\)/);
  assert.match(handler, /isR2MaterialUrl\(material\.file_url\)/);
});

test('Practice and Materials admin queue retains filtering, progress and retry controls', () => {
  assert.match(adminHtml, /data-pq-filter="active"/);
  assert.match(adminHtml, /data-pq-filter="failed"/);
  assert.match(adminHtml, /data-pq-retry/);
  assert.match(adminHtml, /retry_material_index_jobs/);
  assert.match(adminHtml, /retry_material_job/);
  assert.ok(adminHtml.includes('skipped (source needs repair)'));
  assert.match(adminHtml, /Review extracted topics/);
  assert.match(adminHtml, /Add Topics/);
});

test('Add Material supports staged multi-PDF uploads with pre-save topic review', () => {
  assert.match(adminHtml, /id="f_upload"[^>]*multiple/);
  assert.match(adminHtml, /handleBulkPdfFiles\(inp\.files\)/);
  assert.match(adminHtml, /Choose up to 30 PDFs in one batch/);
  assert.match(adminHtml, /scan_material_topics/);
  assert.match(adminHtml, /loadBulkExistingCourseTopics/);
  assert.match(adminHtml, /bulkTopicKey/);
  assert.match(adminHtml, /Nothing has been added to the course yet/);
  assert.match(adminHtml, /bulk-topic-lines/);
  assert.match(adminHtml, /saveBulkMaterials/);
  assert.match(adminHtml, /if\(file\.materialId\)\{saved\.push\(file\);continue;\}/);
});

test('Bulk PDF save creates each material once and links source topics per PDF', () => {
  const start = adminHtml.indexOf('async function saveBulkMaterials(');
  const end = adminHtml.indexOf('function wireUpload()', start);
  const handler = adminHtml.slice(start, end);
  assert.match(handler, /api\('save',\{table:'materials',data:fileData\}/);
  assert.match(handler, /material_id:item\.materialId/);
  assert.match(handler, /import_scanned_material_topics/);
  assert.match(handler, /file\.materialId/);
  assert.match(handler, /Retry Save Changes; already-saved PDFs will not be duplicated/);
});

test('Bulk PDF review stays inside the single existing Add Material upload field', () => {
  const uploadStart = adminHtml.indexOf("if (f.type === 'upload')");
  const uploadEnd = adminHtml.indexOf("if (f.type === 'hidden')", uploadStart);
  const uploadField = adminHtml.slice(uploadStart, uploadEnd);
  assert.match(uploadField, /id="f_upload"[^>]*multiple/);
  assert.match(uploadField, /id="materialTopicReview"/);
  assert.match(uploadField, /pdf-upload-review/);
  assert.doesNotMatch(adminHtml, /upStatus'\)\.insertAdjacentElement\('afterend',host\)/);
  assert.match(adminHtml, /uploadField\.appendChild\(host\)/);
});
