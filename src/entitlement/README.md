# Current entitlements

`product(user, customer, id, code)` records each observed native Stripe Product for
one account/Customer pair. `entitlement(user, customer, product, feature)` stores
only currently granted native Feature lookup keys. Neither table stores state,
timestamps or history. Product codes remain required; missing native metadata is
explicit `unknown`. A Product without grants remains visible as a parent with no
children, including unknown Products and fully refunded purchases. Disputes, including lost
chargebacks, do not by themselves remove purchase grants.

The parent key is `(user, customer, id)` and the child key adds `feature`. Composite
foreign keys bind the parent's `(user, customer)` to the sole `stripe` mapping and
the child's full account/Customer/Product identity to its parent. Auth deletion
cascades through that chain. Primary keys support account reads; both tables have
Customer indexes for synchronization and direct operator lookup.

[`EntitlementSchema`](schema/EntitlementSchema.ts) exposes Product ID, readable code
and Feature key. Every returned row grants its Feature; at least one source suffices.
[`readEntitlementsFx`](fx/readEntitlementsFx.ts) filters by the admitted Auth user and
joins its parent using all three identity columns, with no Stripe I/O.
[`readEntitlementsFn`](serverfn/readEntitlementsFn.ts) publishes protected GET reads;
[`syncEntitlementsFn`](serverfn/syncEntitlementsFn.ts) publishes POST reconciliation.
Both retain existing Origin, live-ban and request-budget admission. Reconciliation returns the current admitted account projection after synchronization commits, so Hub needs no follow-up GET. Browser input selects no identity. The bounded account transport is
[`readHttpEntitlementsFx`](fx/readHttpEntitlementsFx.ts). Hub consumes these rows for
ownership display. Hosted Game and Studio enforce current SQL grants independently of that display. Runtime Features (`mini`, `serakki`), official-content Features (`serapack-mini`, `serapack-serakki`), Studio and edition-specific desktop Features have separate responsibilities. Official Game reads and renewals require runtime plus content; community requires the full runtime. Studio entry and private Studio signing require `studio`. Missing grants return403; SQL failures return503 without protected work or Stripe fallback. Existing signed grants retain expiry. Desktop downloads independently require `desktop-mini` or `desktop-serakki` before issuing any destination; other runtime/content Features never substitute for them.

Cloud Game and Studio parent routes borrow the existing protected SQL reader for
fresh entry admission, independently of Hub's display cache. Explicit missing base
access redirects to Claim; an existing owner missing another required Feature
stops at the cloud access status before private child work. Claim index guards
also read fresh grants, preventing stale owned display from overriding that entry.
API/data/media checks above remain independent. Native desktop admission is unchanged.

The [`Stripe synchronizer`](../stripe/fx/syncStripeEntitlementsFx.ts) exclusively owns
replacement: Customer lock, complete fresh read, DELETE parents with cascaded
children, INSERT parents and granted children, commit. Empty sets clear both tables
for that Customer. Failure preserves the last complete set. Webhooks and manual
Refresh use this exact owner. [Stripe](../stripe/README.md) owns purchase policy and
native Feature mapping; [migrations](../database-migration/README.md) own the fresh
pre-release database baseline. Native Active Entitlements and subscriptions are
not used.
