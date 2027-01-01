# imo alpha — Firestore Security Specification

## 1. Data Invariants
1. A private user profile (`/users/{userId}`) containing `email` and raw `phone` is readable and writable **only** by the authenticated, email-verified owner (`request.auth.uid == userId`).
2. Public calling cards (`/directory/{userId}`) never store raw `email` or raw `phone` (only `phoneMasked` like `+966 ••• 4567`). Writes are restricted to the owner (`userId == request.auth.uid`).
3. Phone lookup entries (`/phone_directory/{phoneHash}`) use a 64-character lowercase SHA-256 hex digest as document ID. `list` is strictly forbidden (`allow list: if false`) so attackers cannot enumerate phone numbers.
4. Contacts (`/users/{userId}/contacts/{contactUserId}`) and call logs (`/users/{userId}/calls/{callId}`) are strictly owner-only subcollections.
5. A conversation (`/conversations/{conversationId}`) has two immutable participants (`participantA` and `participantB`). Only those two users may `get`, `list`, `create`, or `update` the conversation.
6. Every message (`/conversations/{conversationId}/messages/{messageId}`) is protected by a Master Gate `get()` on its parent conversation verifying participant membership. Only the sender may create (`senderId == request.auth.uid`), and only the receiver may update `status` (`sent` -> `delivered` / `read`).
7. All `createdAt` / `updatedAt` timestamps must equal `request.time`. All IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars, conversation IDs <= 260 chars). All strings have strict `.size()` bounds.

## 2. The Dirty Dozen Adversarial Payloads
1. **Identity Spoofing on `/users/{victimUid}`**: Authenticated user A writes to `/users/userB` with `userId: 'userB'`. Expected: `PERMISSION_DENIED`.
2. **Shadow Field Injection on `/users/{uid}`**: Owner creates profile with extra field `isAdmin: true`. Expected: `PERMISSION_DENIED` (`hasOnly` rejects shadow field).
3. **Unverified Email Write**: User with `email_verified: false` writes to `/directory/{uid}`. Expected: `PERMISSION_DENIED`.
4. **PII Blanket Read on `/users/{otherUid}`**: Authenticated user A runs `get` or `list` on `/users/userB`. Expected: `PERMISSION_DENIED`.
5. **Phone Enumeration Scrape on `/phone_directory`**: Authenticated user runs `list` on `/phone_directory`. Expected: `PERMISSION_DENIED`.
6. **ID Poisoning on `/directory/{1500_char_id}`**: User sends 1,500-byte document ID or spaces/symbols. Expected: `PERMISSION_DENIED`.
7. **Timestamp Forgery on `/conversations/{cid}/messages/{mid}`**: Sender sets `createdAt` to client clock `2020-01-01`. Expected: `PERMISSION_DENIED` (`request.time` enforced).
8. **Cross-Tenant Message Read**: Non-participant user C reads `/conversations/userA__userB/messages/m1`. Expected: `PERMISSION_DENIED` (Master Gate).
9. **Sender Impersonation**: User A creates message in `userA__userB` with `senderId: 'userB'`. Expected: `PERMISSION_DENIED`.
10. **Value Poisoning on Message Update**: Receiver updates `status` AND tampers with `text` field. Expected: `PERMISSION_DENIED` (`affectedKeys().hasOnly(['status'])`).
11. **Immutable Owner Change on `/users/{uid}/contacts/{cid}`**: User updates contact changing `ownerId` or `createdAt`. Expected: `PERMISSION_DENIED`.
12. **Oversized Message Payload**: Sender submits `text` with > 4,000 characters. Expected: `PERMISSION_DENIED`.
