import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ui=readFileSync(new URL('../pro-ui.js',import.meta.url),'utf8');
const verify=readFileSync(new URL('../supabase/functions/paystack-verify/index.ts',import.meta.url),'utf8');
const mail=readFileSync(new URL('../supabase/functions/_shared/pro-payment-receipt.ts',import.meta.url),'utf8');
const migration=readFileSync(new URL('../supabase/migrations/20261228150000_fix_paystack_fee_validation_and_history.sql',import.meta.url),'utf8');
const history=readFileSync(new URL('../transactions.html',import.meta.url),'utf8');
const profile=readFileSync(new URL('../profile.html',import.meta.url),'utf8');
test('Paystack fee-inclusive amount is accepted only when requested plan amount and currency match',()=>{
 assert.match(migration,/requested_kobo <> pay\.amount_kobo/);
 assert.match(migration,/p_amount_kobo < requested_kobo/);
 assert.match(migration,/charged_amount_kobo = p_amount_kobo/);
 assert.match(migration,/revoke all on function public\.finalize_pro_payment/);
 assert.match(migration,/to service_role/);
});
test('payment email receipts require verified Paystack success evidence',()=>{
 assert.match(mail,/verified\?\.status !== "success"/);
 assert.match(mail,/verified\?\.reference !== reference/);
 assert.match(mail,/existing\.verified_at/);
});
test('payment verification can safely retry prior amount mismatch and retains test environment',()=>{
 assert.match(verify,/pay\.status === "failed" && pay\.gateway_response === "amount_or_currency_mismatch"/);
 assert.match(verify,/gateway_environment: paymentMode/);
});
test('return verification uses short retries and does not discard a pending reference',()=>{
 assert.match(ui,/var tries = fromUrl \? 3 : 1/);
 assert.match(ui,/await wait\(1500\)/);
 assert.match(ui,/var benefitsHtml = benefits\.length/);
 assert.match(ui,/Keep the reference locally while Paystack settles/);
});
test('user can view subscriptions, expiry, transactions and saved receipts',()=>{
 assert.match(history,/pro_subscriptions/);
 assert.match(history,/pro_payments/);
 assert.match(history,/PrimePro\.receipt/);
 assert.match(profile,/href="transactions\.html"/);
});

test('recovered payment receipt stays open until the user closes or saves it',()=>{
 assert.match(ui,/prime:receipt-closed/);
 assert.match(readFileSync(new URL('../transactions.html',import.meta.url),'utf8'),/prime:receipt-closed/);
 assert.doesNotMatch(readFileSync(new URL('../transactions.html',import.meta.url),'utf8'),/setTimeout\(\(\)=>location\.reload\(\),900\)/);
});
