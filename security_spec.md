# Security Specification — BCS প্রস্তুতি

## 1. Data Invariants
1. **Default Deny**: All unspecified Firestore paths reject all reads and writes.
2. **Owner-Only Admin**: Only a verified Google account with `request.auth.token.email == 'nafitheqa@gmail.com'` and `request.auth.token.email_verified == true` passes `isAdmin()`. No custom claims, no client role flags, no public admin sign-up collection.
3. **Strict User Data Isolation (Zero Cross-User Leakage)**:
   - `users/{userId}` can only be read, created, or updated by `request.auth != null && request.auth.uid == userId`.
   - `users/{userId}/sessions/{sessionId}` can only be listed, fetched, created, or deleted by `request.auth != null && request.auth.uid == userId` and requires `ownerId == request.auth.uid` on every document.
   - `users/{userId}` documents contain NO `role` or `isAdmin` field, making privilege escalation impossible.
4. **Master Gate & Immutability**:
   - `users/{userId}/sessions/{sessionId}` creation requires the parent `/users/{userId}` document to exist via `exists()`.
   - `uid`, `ownerId`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` are pinned to `request.time`.
5. **Size & Schema Bounds**: Every string and map has explicit `.size()` bounds and strict `hasAll` / `hasOnly` key allowlists.

## 2. Adversarial ("Dirty Dozen") Payloads
1. **Cross-user profile read**: User B attempts `get /users/userA`. Expected: `PERMISSION_DENIED`.
2. **Cross-user history list**: User B attempts `list /users/userA/sessions`. Expected: `PERMISSION_DENIED`.
3. **Cross-user session spoof write**: User B creates `/users/userA/sessions/s1` with `ownerId: 'userA'`. Expected: `PERMISSION_DENIED`.
4. **OwnerId spoofing in own subcollection**: User A creates `/users/userA/sessions/s1` with `ownerId: 'userB'`. Expected: `PERMISSION_DENIED`.
5. **Privilege escalation / shadow field**: User A creates `/users/userA` with extra field `isAdmin: true` or `role: 'admin'`. Expected: `PERMISSION_DENIED`.
6. **Non-admin reads admin config**: Regular user reads `/appConfig/main`. Expected: `PERMISSION_DENIED`.
7. **Non-admin writes admin config**: Regular user writes `/appConfig/main`. Expected: `PERMISSION_DENIED`.
8. **Spoofed unverified admin email**: Account with `email: 'nafitheqa@gmail.com'` and `email_verified: false` reads/writes `/appConfig/main`. Expected: `PERMISSION_DENIED`.
9. **Client-forged timestamp**: User A creates session with `createdAt` set to a past timestamp (`!= request.time`). Expected: `PERMISSION_DENIED`.
10. **ID poisoning**: User A creates `/users/userA/sessions/` with a 1.5KB invalid document ID containing `$` or spaces. Expected: `PERMISSION_DENIED`.
11. **Oversized field / Denial of Wallet**: User A creates `/users/userA` with a 50KB `displayName`. Expected: `PERMISSION_DENIED`.
12. **Immutable field mutation**: User A updates `/users/userA` attempting to alter `uid` or `createdAt`. Expected: `PERMISSION_DENIED`.
13. **Username hijack / overwrite**: User B attempts to `update` `/usernames/rafi_bcs` owned by User A. Expected: `PERMISSION_DENIED`.
14. **Username list scraping**: Any user attempts `list /usernames`. Expected: `PERMISSION_DENIED`.
15. **Username email/PII leak**: User A attempts to write an `email` field inside `/usernames/rafi_bcs` or a `@` handle in `/leaderboard/userA`. Expected: `PERMISSION_DENIED`.
16. **Invalid/reserved username poisoning**: User A attempts to claim `/usernames/admin` or `/usernames/Bad@Name`. Expected: `PERMISSION_DENIED`.
17. **Cross-user feedback read**: User B attempts `get` or `list` `/feedback` belonging to User A. Expected: `PERMISSION_DENIED`.
18. **Feedback reply/status spoof**: User A creates or updates `/feedback/f1` setting `status: 'resolved'` or injecting `adminReply`. Expected: `PERMISSION_DENIED`.
19. **Immutable feedback messages & replies**: User A attempts `update` on sent `/feedback/f1`, or Admin attempts to edit an existing `adminReply` on `/feedback/f1`. Expected: `PERMISSION_DENIED`.
