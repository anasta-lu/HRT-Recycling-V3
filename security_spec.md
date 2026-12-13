# RazorERP Security Specification (Phase 0 — Payload-First Security TDD)

## 1. Data Invariants

1. **Tenant Isolation (`ownerId`)**: Every organization, client, order, asset, salesOrder, and settlement belongs strictly to `ownerId == request.auth.uid`. No user can read, list, create, update, or delete another tenant's documents.
2. **Verified Email Gate**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Referential Integrity**:
   - An `Order` cannot be created unless its `clientId` exists in `/clients/{clientId}` and belongs to `request.auth.uid`.
   - An `Asset` cannot be created unless its `orderId` exists in `/orders/{orderId}` and belongs to `request.auth.uid`.
   - A `SalesOrder` cannot be created unless its `assetId` exists in `/assets/{assetId}` and belongs to `request.auth.uid`.
   - A `Settlement` cannot be created unless its `orderId` exists in `/orders/{orderId}` and belongs to `request.auth.uid`.
4. **Immutability**: `ownerId`, `createdAt`, and relational parent foreign keys (`clientId`, `orderId`, `assetId`) are immutable after creation.
5. **Temporal Integrity**: `createdAt == request.time` on creation; `updatedAt == request.time` on creation and every update.
6. **Terminal State Locking**:
   - `orders` with `stage == 'Settled'` cannot be modified by standard tenants (admin override only).
   - `salesOrders` with `fulfillmentStatus == 'Delivered'` cannot be modified by standard tenants (admin override only).
   - `settlements` with `status == 'Paid'` cannot be modified by standard tenants (admin override only).
7. **PII Isolation**: Client documents contain contact emails/phones and are strictly gated by `resource.data.ownerId == request.auth.uid` on both `get` and `list`. Organizations are strictly keyed by `orgId == request.auth.uid` with `allow list: if false`.
8. **Strict Key & Size Enforcement**: Every `create` checks `hasAll` + `hasOnly`; every `update` uses action-based `affectedKeys().hasOnly(...)` combined with `isValid[Entity](incoming())`; every string enforces `.size()` limits and regex guards on IDs/codes; arrays enforce `.size() <= 8` and allowlist membership.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Collection | Malicious Payload / Condition | Expected Result |
|---|---------------|-------------------|-------------------------------|-----------------|
| 1 | **Identity Spoofing** | `clients` (create) | `{ "ownerId": "victim_uid", ...validFields }` by `attacker_uid` | `PERMISSION_DENIED` |
| 2 | **Shadow Field Injection** | `organizations` (create) | `{ ...validOrg, "isSuperAdmin": true }` | `PERMISSION_DENIED` |
| 3 | **Orphaned Order Creation** | `orders` (create) | `{ ...validOrder, "clientId": "nonexistent_client" }` | `PERMISSION_DENIED` |
| 4 | **Cross-Tenant Asset Attachment** | `assets` (create) | `{ ...validAsset, "orderId": "other_tenant_order_id" }` | `PERMISSION_DENIED` |
| 5 | **ID Poisoning** | `assets` (create) | Document ID `"../bad$id!"` or 200-char string | `PERMISSION_DENIED` |
| 6 | **Timestamp Forgery** | `orders` (create) | `{ ...validOrder, "createdAt": "2020-01-01T00:00:00Z" }` (not `request.time`) | `PERMISSION_DENIED` |
| 7 | **Immutable Field Tampering** | `orders` (update) | Change `ownerId` or `clientId` or `createdAt` | `PERMISSION_DENIED` |
| 8 | **Terminal State Bypass** | `settlements` (update) | Update `netClientPayout` when `existing().status == 'Paid'` | `PERMISSION_DENIED` |
| 9 | **Value Poisoning on Update** | `assets` (update) | Update `binLocation` to a 500-char string or boolean | `PERMISSION_DENIED` |
| 10 | **Array Overflow / Invalid Cert** | `organizations` (update) | `certifications: ["R2v3", "FakeCert", ...9 items]` | `PERMISSION_DENIED` |
| 11 | **PII Blanket Scraping** | `clients` (list/get) | Unscoped `getDocs(collection(db, 'clients'))` or reading another tenant's `clientId` | `PERMISSION_DENIED` |
| 12 | **Unverified Email Spoofing** | `settlements` (update) | Auth token with `email: "ms.anastalu@gmail.com"`, `email_verified: false` | `PERMISSION_DENIED` |
