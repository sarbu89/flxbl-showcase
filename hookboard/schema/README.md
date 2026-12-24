# Hookboard schema — `Hookboard` v1.0.0

One schema, two entities, no relationships. The canonical definition is
[`hookboard.schema.json`](./hookboard.schema.json); it is the only schema
version used by the live demo (no v1.1, no migration).

| Entity | Fields | Purpose |
| --- | --- | --- |
| `Order` | `reference` (STRING, searchable), `customer` (STRING), `amount` (NUMBER), `stage` (ENUM `draft` \| `confirmed` \| `fulfilled` \| `cancelled`) | Fictional source record. Creating an Order makes FLXBL emit `entity.created`; a stage change emits `entity.updated`; deleting emits `entity.deleted`. |
| `Event` | `eventId` (STRING, searchable), `eventType` (STRING), `entityName` (STRING), `entityId` (STRING, optional), `occurredAt` (DATETIME), `receivedAt` (DATETIME), `bodySha256` (STRING), `payload` (JSON), `source` (ENUM `event` \| `test` \| `replay`), `seenCount` (NUMBER) | Webhook ledger written only by the receiver after raw-body HMAC verification. `eventId` is the dedupe key; a duplicate delivery increments `seenCount` instead of creating a second record. |

Why only two entities: the focused v0.4.2 patch drops the earlier draft's
`Endpoint` / `Incident` / triage model and the v1.0 → v1.1 migration. The
webhook id → target URL mapping is operator configuration (the receiver reads
secrets from `HOOKBOARD_SECRETS_DIR/<webhookId>`), not a stored entity.

Scopes used by the receiver's scoped API key (minimum):

```
entity:Order:read  entity:Order:create
entity:Event:read  entity:Event:create  entity:Event:update
```

No `*`, no delete, no relationship scopes, no control-plane access.

Seed: `node seed.mjs provision` creates the webhook via the operator admin JWT
and writes the signing secret server-side; `node seed.mjs seed` creates the
fictional Orders through the dynamic API so FLXBL delivers real signed
`entity.created` events to the receiver. See [`../README.md`](../README.md).
