# HISABNAMA Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership & Verified Email**: All documents belong to `ownerId` (the workspace Super Admin) and require `request.auth.token.email_verified == true`.
2. **Module-Level Isolation**: A Family Viewer (e.g., Sohag Bhai) granted `grocery` access has `viewerEmails` on `grocery_*` documents only; private ledgers (`personal_transactions`, `custodial_ledger`, `contacts_ledger`, `accounts`, `cash_exchanges`, `special_expenses`, `trips`) remain inaccessible (`PERMISSION_DENIED`) unless explicitly shared by the Super Admin.
3. **Integer Paisa Invariant**: All monetary values (`amountPaisa`, `openingBalancePaisa`, `currentBalancePaisa`, `totalAmountPaisa`) must be integers (`is int`) and non-negative where applicable.
4. **Immutable Audit & Movement Logs**: `account_movements` and `audit_logs` are append-only (`allow update, delete: if false;`).
5. **Server Timestamp Integrity**: `createdAt` and `updatedAt` must equal `request.time`.
6. **ID Hardening**: All document path IDs match `^[a-zA-Z0-9_-]{1,128}$`.
7. **Zero Unbounded Arrays**: All `viewerEmails` / `editorEmails` lists are capped at `<= 10`; line-item arrays are capped (`items.size() <= 50`, `payments.size() <= 30`, `expenses.size() <= 100`, `entries.size() <= 100`).

## 2. Dirty Dozen Attack Vectors (Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write** on `/personal_transactions/{id}`.
2. **Unverified email** (`email_verified: false`) trying to spoof Super Admin email `calyxordusk@gmail.com`.
3. **Cross-user PII leak**: Non-admin authenticated user reading `/users/{otherUid}`.
4. **Privilege escalation**: Non-admin user creating `/users/{uid}` with `role: "super_admin"`.
5. **Role tampering**: User updating their own `/users/{uid}` `role` or `permissions` field.
6. **Shadow field injection**: Writing an extra undocumented field (`isAdminBypass: true`) to `/personal_transactions/{id}`.
7. **Blanket list scraping**: Family Viewer running `list` on `/personal_transactions` or `/custodial_ledger`.
8. **ID poisoning**: Creating a document with a 300-character or slash-containing ID.
9. **Type poisoning**: Sending `amountPaisa: "5000"` (string instead of int) or `amountPaisa: -100`.
10. **Audit log tampering**: Attempting `update` or `delete` on `/audit_logs/{id}` or `/account_movements/{id}`.
11. **Terminal state bypass**: Modifying a `SETTLED_RETAINED` Direct Fund without Super Admin override.
12. **Client timestamp forgery**: Sending a backdated `createdAt` instead of `request.time`.
