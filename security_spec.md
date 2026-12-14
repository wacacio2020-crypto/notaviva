# NotaViva Firestore Security Specification

## 1. Data Invariants
1. **Strict User Ownership**: Every notebook at `/users/{userId}/notebooks/{notebookId}`, note at `/users/{userId}/notes/{noteId}`, security PIN document at `/users/{userId}/security/pin`, and settings document at `/users/{userId}/preferences/settings` belongs strictly to `userId == request.auth.uid` with verified email (`request.auth.token.email_verified == true`).
2. **Referential Integrity**: A note cannot be created or updated unless `notebookId` references an existing notebook inside `/users/{userId}/notebooks/{notebookId}`.
3. **Immutable Identity & Creation Timestamps**: `id`, `ownerId`, and `createdAt` cannot change after document creation.
4. **Server-Enforced Timestamps**: `createdAt` (on create) and `updatedAt` (on create and update) must match `request.time`.
5. **Bounded Payloads**: All IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars), `tags.size() <= 20`, `pinHash` is strictly a 64-character lowercase SHA-256 hex digest (`^[a-f0-9]{64}$`), `autoLockMinutes` is in `[0, 1, 2, 5, 10, 15, 30, 60]`, and all text/HTML fields enforce strict `.size()` upper bounds.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/list on `/users/u1/notes`, `/users/u1/security/pin`, or `/users/u1/preferences/settings`.
2. Authenticated user `u2` attempting `get` or `list` on `/users/u1/notes`, `/users/u1/security/pin`, or `/users/u1/preferences/settings`.
3. User `u1` with `email_verified: false` attempting to create a notebook, note, security PIN, or user preferences.
4. User `u1` creating a notebook, security PIN, or preferences with `ownerId: "u2"` (identity spoofing).
5. User `u1` creating a notebook with a 200-char document ID containing invalid characters (`../bad`), `/users/u1/security/other`, or `/users/u1/preferences/other`.
6. User `u1` creating a notebook, security PIN, or preferences with an injected shadow field `isAdmin: true`.
7. User `u1` creating a note pointing to a non-existent `notebookId: "nb-missing"`.
8. User `u1` creating a note, security PIN, or preferences with client-forged `createdAt` timestamp instead of `request.time`.
9. User `u1` updating a note, security PIN, or preferences to change `ownerId` or `createdAt`.
10. User `u1` updating a note, security PIN, or preferences with an injected ghost field `verified: true`.
11. User `u1` creating a note with `tags` array exceeding 20 elements or non-string first element.
12. User `u1` creating a notebook with invalid hex color `"red"` or oversized `name` (> 100 chars), creating `/users/u1/security/pin` with plaintext/non-SHA256 `pinHash`, or writing invalid `themeMode`/`autoLockMinutes` in `/users/u1/preferences/settings`.
