# PRIME CBT D1 recovery and completion audit

Audit date: 2026-12-31.

## Recovered from GitHub and deployed

- Nigerian institution directory: 377 source entries (224 universities, 91 polytechnics, 62 colleges), restored by migration 0009.
- FUNAAB academic seed: 1 institution, 11 colleges/faculties, 54 departments and 6 academic levels.
- FUNAAB undergraduate programme seed: 56 programmes.
- Core D1 schema is present for student profiles, canonical courses, course selections, enrollments, registrations, subscriptions, payment transactions and verifications, premium entitlements, admin roles/permissions, referrals, community, notifications, study plans, learning progress, materials, question bank, exam attempts/answers, AI usage and audit logs.
- Admin PIN authentication is D1-backed and deployed.

## Historical records not recoverable from the connected GitHub repository

The repository contains schemas, application code, RPC definitions and small catalogue seeds, but no verified historical row export for:
- the complete canonical course catalogue and departmental course catalogue;
- historical student course selections and enrollments;
- original course syllabus topic rows;
- native learning topic and lesson rows;
- PDF-derived material topic rows;
- the historical question bank (including the reported large question set);
- historical student profiles, progress, exam attempts/answers, subscriptions, payment history, premium entitlements, community records, notifications, referrals and admin history.

Do not fabricate or claim these are restored. Re-enter catalogue/content data through the Admin Panel; user-specific transactional history must not be recreated by guessing.

## Schemas added for re-entry

Migrations 0010-0013 provide D1 structures for the Admin control plane, departmental course catalogue, native learning topics/lessons, lesson question drafts/progress/bookmarks, canonical syllabus topics, PDF-derived material topics, student departmental course selections and storage usage snapshots. Core courses, question_bank, materials and operational tables are reused rather than duplicated.

## Storage limits and measurement

The account is on Workers Free. Current Cloudflare D1 limits are:
- 500 MB maximum per D1 database;
- 5 GB aggregate D1 storage per account;
- 10 D1 databases per Free account.

The exact live primecbt database file size and remaining bytes were not exposed by the connected GitHub integration during this audit. Do not report a guessed current usage or free-space figure. Capture the live file size using Cloudflare D1 database details or wrangler d1 info primecbt and compare it with the 500 MB per-database cap. Account-wide usage must be compared with the 5 GB cap.

## Completion gate

D1 schema foundation can be marked complete after migrations 0010-0013 are deployed and the remote migration history/schema is verified. This does not mean every old application route or Admin Panel operation has been cut over; those require separate feature-level implementation and regression checks.
