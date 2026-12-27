# PRIME CBT Paystack live configuration

## Production API key

The Supabase Edge Functions use `PAYSTACK_SECRET_KEY` only on the server. Production checkout and verification now refuse keys that do not use Paystack's `sk_live_` prefix. Never put a secret key in browser code, Cloudflare Pages assets, Git, or logs.

## Webhook endpoint

Register this HTTPS endpoint in the **Live** Paystack dashboard:

`https://ibuqvaqlkpcqqreybiec.supabase.co/functions/v1/paystack-webhook`

Subscribe to at least `charge.success` and `refund.processed`.

## Webhook signing secret

In Paystack Dashboard → Developers → API configuration, generate a **Live Webhook Signing Secret**. Store it as the Supabase Edge Function secret `PAYSTACK_WEBHOOK_SECRET`. During a rotation overlap, the previous secret can temporarily be stored as `PAYSTACK_WEBHOOK_SECRET_OLD`, then removed after the overlap expires.

When `PAYSTACK_WEBHOOK_SECRET` is configured, the webhook verifies the modern `Paystack-Signature` header against the exact raw request bytes and enforces a five-minute timestamp window. Until then, it safely falls back to the legacy `x-paystack-signature` header, which Paystack sends alongside the modern header while the API secret key remains active. If neither signature can be verified, the endpoint returns 401.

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
