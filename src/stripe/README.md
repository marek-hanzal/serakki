# Stripe products, Customers and ownership

Stripe is the runtime source for offers and completed purchases. Terraform's
[`infra/stripe.json`](../../infra/stripe.json) declares Products; application code
never reads that file and SQL stores only the unique account-to-Customer binding
in `stripe(user, customer)`. Reading an account without a binding returns no
licenses and creates no Customer.

Verified registration completion uses [`ensureStripeCustomerFx`](fx/ensureStripeCustomerFx.ts)
after its atomic Terms/default-role transaction. It reuses an existing binding;
otherwise [`createStripeCustomerFx`](fx/createStripeCustomerFx.ts) creates a Customer
with the verified email and persists its ID. SQL remains the only account mapping;
Customer metadata contains no reverse user ID. An account is complete only after
this binding exists; an unfinished account can request another confirmation link.
HTTP runs outside the SQL transaction. Once Stripe returns an ID, persistence is
uninterruptible so disconnecting the browser does not discard that result.

Creation uses Effect with two retries, exponential jitter starting at 500ms,
a 4s attempt timeout and 15s total budget. Network errors, 409, 429 and 5xx retry;
`Stripe-Should-Retry` overrides the status decision. Retries use identical email
bytes; repeated completion requests retain the same opaque environment/account key.
If the verified email changes while creation is unresolved, Stripe rejects the
parameter mismatch; reconciliation is required instead of creating with a new key.
Stripe can forget an idempotency key after 24h: each attempt must fit inside 24h
from the first persisted Terms acceptance, a conservative lower bound of its
creation time. A fresh receipt cannot extend that window. An unresolved operation
or old account without a binding then requires reconciliation and a manual SQL
binding rather than blind creation. Existing bindings remain usable after that
window. The completion RPC allows 30s for Auth, SQL and Stripe settlement.

[`createStripeCatalogFx`](fx/createStripeCatalogFx.ts) owns cancellable, bounded,
paginated native Stripe reads. Product admission requires the exact runtime
`APP_ENV` in `metadata.environment`, a stable `metadata.license`, and
`metadata.type` of `public` or `premium`. `metadata.kind` distinguishes
`serapack` from `service`; a serapack also declares its exact `metadata.pack`.
Names and descriptions come from native Product fields. Unmanaged Products and
other environments do not enter the catalogue. Malformed managed Products and
provider failures fail the operation rather than returning an empty catalogue.

The admitted product catalogue uses one native Effect cache per factory/process.
Only successful reads remain cached, for 15 minutes after completion; failures and
interrupted reads are not retained. Concurrent callers share the pending read,
and cancelling one caller leaves it running for the others. Once all waiting
callers cancel, the shared request is interrupted and the next caller starts
fresh. Expiry refreshes on demand with the existing 15-second read budget; a failed
refresh returns its failure rather than stale catalogue data. Each process can
hold a different catalogue snapshot within this window. No persistent cache or
invalidation endpoint exists. `stripe.http` timings describe actual requests;
catalogue cache hits emit no new HTTP timing.

Ownership reads use only the authenticated account's mapped Customer and completed
one-time Checkout Sessions with `paid` or `no_payment_required` status. Every
line-item page is read; archived Products still resolve historical purchases.
These ownership reads, including historical Product lookups, bypass the catalogue
cache and remain live.
Hub's document-owned Effect cache separately reuses successful product presentation for
five minutes and ownership presentation for thirty seconds, keyed by the admitted
account. Failed reads do not receive those freshness windows. This private
document cache never enters SSR hydration and is invalidated on document retirement;
it neither changes server admission nor grants access.
Any refund, including a partial refund, or a lost dispute revokes all licenses
from that purchase. Pending and won disputes do not revoke it. Another valid
purchase can still prove the same ownership. Public access does not itself prove
ownership: a free game will eventually require a completed zero-cost order.

The current [`LicenseSchema`](schema/LicenseSchema.ts) proves permanent serapack
ownership only. Services appear in the catalogue but do not grant permanent
licenses. Timed Studio terms, `from`, `to`, and `retention` await the offer and
checkout design. Those terms must be captured on the purchase; mutable current
Product metadata must never reinterpret historical duration. Session creation
time is not payment completion time.

[`StripeServerFns`](serverfn/StripeServerFns.ts) uses the existing authenticated,
rate-limited, `no-store` cloud admission. No caller-supplied user or Customer
selects ownership. The server alone receives `STRIPE_API_KEY`; API failures expose
no Stripe response bodies, credentials, or customer details. Catalogue and
ownership are read projections, not a synchronized entitlement store or authorization gate
for Game, Studio, premium media, or cloud sync. Prices, checkout creation,
webhooks and purchase writes remain outside this boundary.
