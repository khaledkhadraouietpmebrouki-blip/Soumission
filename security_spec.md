# Security Specification & Threat Model

## 1. Data Invariants
1. **Strict Ownership**: Every document in `/users/{userId}` belongs exclusively to `request.auth.uid == userId`. Every document in `/tenders/{tenderId}` has an immutable `ownerId` matching `request.auth.uid`.
2. **Email Verification Mandate**: All authenticated read/write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Audit & Ownership Fields**: `ownerId` (or `uid` on user profiles) and `createdAt` can never be changed after creation. `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on both create and update.
4. **No Shadow Fields**: `hasAll` and `hasOnly` enforce exact schema keys on create, and `affectedKeys().hasOnly(...)` restricts updatable fields per action.
5. **Bounded Collections & Sizes**: Every string has strict length bounds, `tenderDate` and `wilayaCode` match regex patterns, `projects` is capped at 120 items, `contractors` is capped at 30 items, and `bids` map is capped at 3600 entries.
6. **Path Variable Hardening**: All single-document operations validate `{userId}` and `{tenderId}` against `^[a-zA-Z0-9_\\-]+$` and length `<= 128`.
7. **Secure List Queries**: `allow list` on `/tenders` explicitly evaluates `resource.data.ownerId == request.auth.uid`. `/users` prohibits listing entirely.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading or writing `/tenders/t1` with `request.auth == null`.
2. **Unverified Email**: Writing `/tenders/t1` with `request.auth.token.email_verified == false`.
3. **Cross-Tenant Read (GET)**: User B attempting `get(/tenders/userA_tender)`.
4. **Cross-Tenant List (Scraping)**: User B running `list(/tenders)` without `where('ownerId', '==', userB.uid)`.
5. **Identity Spoofing on Create**: User A creating `/tenders/t2` with `ownerId: "userB_uid"`.
6. **Shadow / Ghost Field Injection**: User A creating `/tenders/t3` with an extra field `{ ..., isAdmin: true }`.
7. **Oversized ID Poisoning**: Creating `/tenders/${'a'.repeat(200)}` or ID containing invalid characters (`../hack`).
8. **Timestamp Forgery on Create**: Creating `/tenders/t4` with client-forged `createdAt` not equal to `request.time`.
9. **Immutable Owner Mutation on Update**: User A updating `/tenders/t1` to change `ownerId` to `"userB_uid"`.
10. **Immutable CreatedAt Mutation on Update**: User A updating `/tenders/t1` to modify `createdAt`.
11. **Value Poisoning / Type Mismatch**: Updating `/tenders/t1` with `tenderNumber: 12345` (number instead of string) or `wilayaCode: "999"` (invalid regex) or `projects` array exceeding 120 items.
12. **PII Leak on Users Collection**: User B attempting `get(/users/userA_uid)` or `list(/users)`.
