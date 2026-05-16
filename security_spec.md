# ForestControl - Security Spec

## Data Invariants
1. A user can only access the app if their email is verified and they exist in the `users` collection with a valid role.
2. An `encargado` can only create records (`registros`). They cannot delete them. They can list/read them.
3. An `admin` can read and write all configurations (predios, faenas, factores, records).
4. `registros` must contain `faenaId`, `numero_guia`, `metros_cubicos`, and these must not be null/empty.
5. Users cannot spoof the `registrado_por` uid in a new record.

## Dirty Dozen Payloads
1. Role Escalation: `encargado` updates `/users/{myId}` to `role: 'admin'`.
2. Ghost Field Injection: payload `{"faenaId": "123", "isVerified": true}`.
3. Deny ID Poisoning: create `registro` with path `registros/[1-MB-JUNK]`.
4. Unauthorized read: anonymous user tries to `/registros` or `/users/someId`.
5. Spoofed Creator: `encargado` creates `registro` with `registrado_por: 'some-other-uid'`.
6. Missing Mandatory Fields: create `registro` without `metros_cubicos`.
7. Invalid Type: create `registro` where `metros_cubicos` is a boolean.
8. Unverified Email Access: user without `email_verified` tries to read `predios`.
9. Admin Lockdown Bypass: Update a 'cerrada' `faena` by a non-admin.
10. Invalid Array: `tags` array contains 100 items (exceeding size limits).
11. Timestamp bypass: `createdAt` is a string instead of server timestamp.
12. Orphaned Registration: creating a record pointing to a non-existent `faenaId`.

## The Test Runner
A `firestore.rules.test.ts` will verify these payloads.
