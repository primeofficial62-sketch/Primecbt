# PRIME CBT push notification architecture

## Ownership

- D1 owns push tokens, notification preferences, notification delivery records and notification audit history.
- Cloudflare Workers authenticate requests and coordinate push delivery.
- Supabase is used only for Auth/Identity; it is not the owner of push-token or notification data.
- R2 is not used for push delivery.

## Current status

The push-notification cutover is not yet complete. Do not enable a production sender or create another database copy of push preferences until the D1 Worker endpoint and delivery tests are complete.

The previous Supabase-specific push setup is not part of the target architecture. Do not configure public push tables or database RPCs for this feature.

## Required completion checks

1. Confirm D1 schema for push tokens, user preferences and delivery logs.
2. Implement authenticated Worker endpoints for token registration and removal.
3. Validate platform, token format, user ownership and duplicate-token handling.
4. Implement a Worker-side sender using the approved Firebase Cloud Messaging credentials.
5. Store delivery attempts and failures in D1.
6. Verify logout, token rotation, opt-out and account deletion behavior.
7. Keep all Firebase private keys and push secrets in Cloudflare Worker secrets; never commit them.
8. Run staging tests before enabling production delivery.

## Firebase credential handling

Use the approved Firebase project and its Web Push configuration. Keep the service-account JSON private. Store only the required credential values as Worker secrets after the D1-backed sender is implemented and reviewed.

## Release restriction

No merge or Cloudflare deployment is authorized during the current database-completion phase. Push delivery remains disabled until Phase 1 D1 integration and security tests pass.
