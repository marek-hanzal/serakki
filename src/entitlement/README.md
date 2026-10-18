# Current entitlements

`product(user, customer, id, code)` records each observed native Stripe Product for
one account/Customer pair. `entitlement(user, customer, product, feature)` stores
only currently granted native Feature lookup keys. Neither table stores state,
timestamps or history. Product codes remain required; missing native metadata is
explicit `unknown`. A Product without grants remains visible as a parent with no
children, including unknown Products and refunded/lost purchases.

The parent key is `(user, customer, id)` and the child key adds `feature`. Composite
foreign keys bind the parent's `(user, customer)` to the sole `stripe` mapping and
the child's full account/Customer/Product identity to its parent. Auth deletion
cascades through that chain. Primary keys support account reads; both tables have
Customer indexes for synchronization and direct operator lookup.

[`EntitlementSchema`](schema/EntitlementSchema.ts) exposes Product ID, readable code
and Feature key. Every returned row grants its Feature; at least one source suffices.
[`readEntitlementsFx`](fx/readEntitlementsFx.ts) filters by the admitted Auth user and
joins its parent using all three identity columns, with no Stripe I/O.
[`EntitlementServerFns`](serverfn/EntitlementServerFns.ts) publishes protected GET
and POST reconciliation through existing Origin, live-ban and request-budget
admission. Browser input selects no identity. The bounded account transport is
[`readHttpEntitlementsFx`](fx/readHttpEntitlementsFx.ts). Hub consumes these rows for
ownership display; Game/Studio enforcement is not introduced here.

The [`Stripe synchronizer`](../stripe/fx/syncStripeEntitlementsFx.ts) exclusively owns
replacement: Customer lock, complete fresh read, DELETE parents with cascaded
children, INSERT parents and granted children, commit. Empty sets clear both tables
for that Customer. Failure preserves the last complete set. Webhooks and manual
Refresh use this exact owner. [Stripe](../stripe/README.md) owns purchase policy and
native Feature mapping; [migrations](../database-migration/README.md) own the fresh
pre-release database baseline. Native Active Entitlements and subscriptions are
not used.
