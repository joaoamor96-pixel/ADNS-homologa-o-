# Security Specification — ADNS – Gestão da Igreja (Homologação)

## 1. Data Invariants

1. **Public Form Isolation (Write-Only Create)**: Unauthenticated visitors may ONLY `create` documents in `/submissions/{submissionId}` with `status == 'PENDENTE'`, `lgpdConsent == true`, server timestamps (`submittedAt == request.time`, `updatedAt == request.time`), and zero administrative review fields (`reviewedByUid`, `reviewedByEmail`, `reviewedAt`, `rejectionReason`). Public visitors have ZERO `read`, `update`, or `delete` access to `/submissions`, `/families`, `/members`, or `/admins`.
2. **Email-Verified Admin Gate**: All administrative reads and writes require `request.auth != null`, `request.auth.token.email_verified == true`, and either the bootstrapped `ADMIN_GERAL` (`joao.amor96@gmail.com`) or an active document at `/admins/$(request.auth.uid)` with `active == true` and `role in ['SECRETARIO', 'ADMIN_GERAL']`.
3. **Immutable Audit & Source References**: `submittedAt`, `protocolId` on submissions; `createdAt`, `createdByUid`, `sourceSubmissionId` on families; `approvedAt`, `approvedByUid`, `approvedByEmail`, `sourceSubmissionId`, `familyId` on members; and all entries in `history` subcollections cannot be modified or deleted after creation.
4. **Atomic Approval Invariant**: Member documents on creation must reference an existing or synchronously batched family document (`existsAfter(/databases/$(database)/documents/families/$(incoming().familyId))`), and history logs must reference an existing or batched parent document.
5. **Strict Schema & Bounds**: Every collection validates required and allowed keys (`keys().hasAll(...)` + `keys().hasOnly(...)`), string lengths, date formats (`^\d{4}-\d{2}-\d{2}$`), bounded `children` arrays (`<= 10`), and document IDs (`^[a-zA-Z0-9_\-]+$`, `<= 128`).
6. **Admin-Geral-Only Destructive Operations & Central Immutable Audit**: Deletion of pending `/submissions/{id}`, `/members/{id}`, and `/families/{id}` is restricted exclusively to `isAdminGeral()`. `SECRETARIO` cannot delete records. Every administrative mutation or deletion records an immutable event in `/auditLogs/{logId}` (`update, delete: if false`), and deletion audit entries require `isAdminGeral()`.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)

1. **Unauthenticated List Submissions**: `getDocs(collection(db, 'submissions'))` without auth -> DENIED.
2. **Unauthenticated Read Member PII**: `getDoc(doc(db, 'members', 'mem_1'))` without auth -> DENIED.
3. **Status Shortcutting on Public Create**: Unauthenticated `setDoc` to `/submissions/SOL_1` with `"status": "APROVADO"` -> DENIED.
4. **Missing LGPD Consent on Public Create**: Unauthenticated `setDoc` to `/submissions/SOL_1` with `"lgpdConsent": false` -> DENIED.
5. **Shadow Ghost Field Injection**: Unauthenticated `setDoc` to `/submissions/SOL_1` adding `"isAdmin": true` or `"reviewedByUid": "attacker"` -> DENIED.
6. **Timestamp Spoofing**: Public `setDoc` to `/submissions/SOL_1` with `"submittedAt": "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` -> DENIED.
7. **Unverified Email Admin Spoof**: Authenticated user whose token has `"email": "joao.amor96@gmail.com"` and `"email_verified": false` attempting to read `/members` -> DENIED.
8. **Unauthorized Logged-in Google User**: Signed-in Google user not in `/admins/{uid}` attempting `getDocs(collection(db, 'submissions'))` -> DENIED.
9. **Privilege Escalation**: Non-`ADMIN_GERAL` (`SECRETARIO`) attempting `setDoc` on `/admins/uid_2` with `"role": "ADMIN_GERAL"` or `deleteDoc` on `/members/mem_1` or `/submissions/SOL_1` -> DENIED.
10. **ID Poisoning / Resource Exhaustion**: Writing `/submissions/` with a 500-character ID or invalid characters (`../hack`) or `children` array with 25 entries -> DENIED.
11. **Post-Approval Mutation of Immutable Submission Fields / Approved Submission Delete**: Admin updating `submittedAt` or `protocolId` on `/submissions/SOL_1`, transitioning `APROVADO` back to `PENDENTE`, or deleting an `APROVADO` submission -> DENIED.
12. **Audit Log Tampering**: Admin attempting `updateDoc` or `deleteDoc` on `/submissions/SOL_1/history/log_1` or `/auditLogs/log_1` -> DENIED.
