# PRIME CBT Paystack live configuration

## Production API key

The Supabase Edge Functions use separate server-only credentials: `PAYSTACK_SECRET_KEY` (`sk_live_...`) for live mode and `PAYSTACK_TEST_SECRET_KEY` (`sk_test_...`) for test mode. The server selects the credential from the `pro_mode` setting and rejects a key whose prefix does not match that mode. Never put a secret key in browser code, Cloudflare Pages assets, Git, or logs.

## Webhook endpoint

Register this HTTPS endpoint in the **Live** Paystack dashboard:

`RETIRED — do not use the old Supabase webhook. Use the D1-backed PRIME CBT Worker payment webhook only after the payment cutover is completed.`

Subscribe to at least `charge.success` and `refund.processed`.

## Webhook signing secret

In Paystack Dashboard → Developers → API configuration, generate a **Live Webhook Signing Secret**. Store it as the Supabase Edge Function secret `PAYSTACK_WEBHOOK_SECRET`. During a rotation overlap, the previous secret can temporarily be stored as `PAYSTACK_WEBHOOK_SECRET_OLD`, then removed after the overlap expires.

For test mode, optionally configure `PAYSTACK_TEST_WEBHOOK_SECRET` and `PAYSTACK_TEST_WEBHOOK_SECRET_OLD`; live mode uses `PAYSTACK_WEBHOOK_SECRET` and `PAYSTACK_WEBHOOK_SECRET_OLD`. The webhook verifies the modern `Paystack-Signature` header against the exact raw request bytes and enforces a five-minute timestamp window when the matching mode-specific signing secret is configured. Without it, the legacy signature is checked against the selected mode-specific API key.

## Safe status check

A GET request to the webhook endpoint reports only whether the API key and webhook signing secret are configured and whether the key is recognized as live. It never returns any secret or secret fragment.

## Pricing and rollout

- Basic: free
- Pro: ₦1,500 / month
- Elite: ₦3,500 / 3 months

For the controlled checkout rehearsal, set only `pro_mode` to `test`; keep `premium_launch_mode` at `live` so existing preview allowlists do not receive test-mode entitlements. Add only the approved test account email to `paystack_test_emails`. This dedicated allowlist permits checkout without granting free preview Premium access. A test account does not turn a live Paystack key into a test key: completing checkout with the live key creates a real charge. Use the test account to check eligibility and checkout initialization first; obtain explicit approval before completing a live payment.

## Payment safety

- Initialize payments from the authenticated server function only.
- Verify the transaction with Paystack on the server before activating a plan.
- Confirm reference, amount and currency against the stored payment row.
- Keep webhook event processing idempotent.
- Never alter historical payments or subscription expiry during rollout.


## Admin-managed subscription prices

The active `pro_packages` rows are the single source of truth for both the student-facing plan catalogue and Paystack checkout amounts. The admin panel saves whole-naira prices as kobo in this table. `pro_status()` reads those rows for display, and `paystack-init` reads the selected active row again on the server and sends its `price_kobo` to Paystack. Opening the plan picker refreshes `pro_status()`, so a price saved by an admin appears on the next plan view and is used for the next checkout without creating or editing a separate Paystack plan.

A payment session that was already initialized keeps the amount originally sent to Paystack. If a user starts a new checkout after a price change, the initializer abandons the older pending local payment when its amount differs and creates a new transaction using the updated catalogue price. Historical successful payments and subscriptions are not repriced.


## PRIME CBT branded payment receipts

After Paystack verifies a successful transaction, the payment is finalized first and then a PRIME CBT branded receipt is delivered to the account email through Brevo. The webhook is the server-side delivery path, and the authenticated payment-return verification path also attempts delivery. Receipt delivery is idempotently claimed per successful payment; failed sends are recorded for retry through a subsequent webhook delivery or payment verification.

The in-site confirmation displays the receipt immediately after verified activation. It includes the customer name/email, plan, duration, payment timestamp (WAT), validity end date when available, payment method/provider, currency, transaction reference, receipt number, and total paid. Students can save a PDF using the browser print dialog or download a PNG receipt image. The receipt email is a transactional payment confirmation, not a marketing email.

Required Supabase Edge Function secrets: `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, and `SITE_URL`. Do not expose the API key to the browser. A successful Paystack payment must never be rolled back or withheld because email delivery is unavailable; the in-site receipt remains available and delivery status is shown separately.
