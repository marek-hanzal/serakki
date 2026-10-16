# Stripe product and ownership reads

Stripe is the runtime source for offers and completed purchases. Terraform's
[`infra/stripe.json`](../../infra/stripe.json) declares Products; application code
never reads that file and SQL stores only the unique account-to-Customer binding
in `stripe(user, customer)`. Reading an account without a binding returns no
licenses and creates no Customer.

[`createStripeCatalogFx`](fx/createStripeCatalogFx.ts) owns cancellable, bounded,
paginated native Stripe reads. Product admission requires the exact runtime
`APP_ENV` in `metadata.environment`, a stable `metadata.license`, and
`metadata.type` of `public` or `premium`. `metadata.kind` distinguishes
`serapack` from `service`; a serapack also declares its exact `metadata.pack`.
Names and descriptions come from native Product fields. Unmanaged Products and
other environments do not enter the catalogue. Malformed managed Products and
provider failures fail the operation rather than returning an empty catalogue.

Ownership reads use only the authenticated account's mapped Customer and completed
one-time Checkout Sessions with `paid` or `no_payment_required` status. Every
line-item page is read; archived Products still resolve historical purchases.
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
ownership are read projections, not a synchronized cache or authorization gate
for Game, Studio, premium media, or cloud sync. Prices, checkout creation,
Customer creation, webhooks and purchase writes remain outside this boundary.
