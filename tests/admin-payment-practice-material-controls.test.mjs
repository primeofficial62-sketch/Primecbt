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
