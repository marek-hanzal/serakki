# Stripe products, Customers and ownership

Stripe owns product definitions and completed purchases; Terraform publishes
the public offer snapshot. Terraform's
[`infra/stripe.json`](../../infra/stripe.json) declares Products; application code
never reads that file. SQL stores the unique account-to-Customer binding
in `stripe(user, customer)` and the additive license-history schema described below.
Reading an account without a binding returns no
licenses and creates no Customer.

Verified registration completion uses [`ensureStripeCustomerFx`](fx/ensureStripeCustomerFx.ts)
after its atomic Terms/default-role transaction. It reuses an existing binding;
otherwise [`createStripeCustomerFx`](fx/createStripeCustomerFx.ts) creates a Customer
with the verified email and persists its ID. SQL remains the only account mapping;
Customer metadata contains no reverse user ID. An account is complete only after
this binding exists; an unfinished account can request another confirmation link.
HTTP runs outside the SQL transaction. Once Stripe returns an ID, persistence is
uninterruptible so disconnecting the browser does not discard that result.
Concurrent inserts tolerate either unique-key conflict, then reread the account
binding and require the exact returned Customer. A different binding or a Customer
owned by another account fails closed; settlement never replaces or borrows it.

Creation uses Effect with two retries, exponential jitter starting at 500ms,
a 4s attempt timeout and 15s total budget. Network errors, 409, 429 and 5xx retry;
`Stripe-Should-Retry` overrides the status decision. Retries use identical email
bytes; repeated completion requests retain the same opaque environment/account key.
If the verified email changes while creation is unresolved, Stripe rejects the
parameter mismatch; reconciliation is required instead of creating with a new key.
Stripe can forget an idempotency key after 24h: each attempt must fit inside 24h
from the first persisted Terms acceptance, a conservative lower bound of its
creation time. Revisiting Welcome cannot extend that window. An unresolved operation
or old account without a binding then requires reconciliation and a manual SQL
binding rather than blind creation. Existing bindings remain usable after that
window. The completion RPC allows 30s for Auth, SQL and Stripe settlement.

Terraform's applied active Products publish the public `ProductSchema` projection
as CDN `catalog/stripe.json`. The separate artifact is admitted after Stripe
resources settle, uploaded through S3 Sync and purged before frontend HTML
publication. The web compiler receives neither Stripe credentials nor live
provider data. Inactive offers are omitted; historical purchase reads can still
resolve their archived Products. A failed publication stops the deployment and
can be rerun through the existing workflow.

[`readHttpStripeCatalogFx`](fx/readHttpStripeCatalogFx.ts) reads this static JSON
with ordinary credential-free fetch. Strict DTO admission keeps native/private
Stripe fields out of presentation. There is no live public product-catalog RPC
or API-process product cache. [`createStripeCatalogFx`](fx/createStripeCatalogFx.ts)
retains only bounded live purchase and historical Product reads.

Ownership reads use only the authenticated account's mapped Customer and completed
one-time Checkout Sessions with `paid` or `no_payment_required` status. Every
Session list page expands its payment/charge and first line-item page. Truncated
items continue after the last expanded item; complete expansions need no per-purchase
request. Unique Product IDs from eligible purchases are read in batches of at most
100 through the native `ids` filter, without an active filter, so archived Products
still resolve historical purchases. Every requested Product must resolve exactly
once; missing, duplicate, foreign or truncated batch responses fail closed.
These ownership reads, including historical Product lookups, remain live and do
not use the published product snapshot.
Hub's document-owned Effect cache separately reuses successful product presentation for
five minutes and ownership presentation for thirty seconds, keyed by the admitted
account. Failed reads do not receive those freshness windows. This private
document cache never enters SSR hydration and is invalidated on document retirement;
it neither changes server admission nor grants access.
Any refund, including a partial refund, excludes all licenses from that purchase.
Only charges marked `disputed` read their current charge-bound dispute pages.
A current `lost` outcome excludes that purchase; pending, won, prevented and
closed inquiries retain ownership. A later change from lost to won restores the
purchase on the next fresh ownership read. Missing or foreign dispute evidence
fails closed. Refunds are checked before dispute reads. Another valid
purchase can still prove the same ownership. Public access does not itself prove
ownership: a free game will eventually require a completed zero-cost order.

The current [`LicenseSchema`](schema/LicenseSchema.ts) proves permanent serapack
ownership only. Services appear in the catalogue but do not grant permanent
licenses. Timed Studio terms, `from`, `to`, and `retention` await the offer and
checkout design. Those terms must be captured on the purchase; mutable current
Product metadata must never reinterpret historical duration. Session creation
time is not payment completion time.

`0004-stripe-license` prepares `stripe_license(customer, product, license, at, state)`.
Each row records one processed Customer/Product outcome; the latest `at` owns the
current recorded outcome for that pair, while older rows retain our processing
history. The database generates `at` with `clock_timestamp()` at insertion.
`license` is required and nonblank, has no default and references no local catalogue;
an eventual writer must explicitly supply the Stripe code or an explicit diagnostic
placeholder when metadata is missing. Unknown products and codes remain recordable.
[`LicenseStateSchema`](schema/LicenseStateSchema.ts) owns `active`, `hold` and `inactive`;
these are recorded outcomes, not an access-policy decision. The Customer foreign key
cascades account-owned history cleanup. This first step adds no webhook, history
writer, history reader or change to existing ownership/access behavior.

[`StripeServerFns`](serverfn/StripeServerFns.ts) uses the existing authenticated,
rate-limited, `no-store` cloud admission. No caller-supplied user or Customer
selects ownership. The server alone receives `STRIPE_API_KEY`; API failures expose
no Stripe response bodies, credentials, or customer details. Ownership and the public catalogue are read projections, not a synchronized entitlement store or authorization gate
for Game, Studio, premium media, or cloud sync. Prices, checkout creation,
webhooks and purchase writes remain outside this boundary.
