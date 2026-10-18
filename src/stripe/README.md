# Stripe products, Customers and ownership

Stripe owns product definitions and completed purchases; Terraform publishes
the public offer snapshot. Terraform's
[`infra/stripe.json`](../../infra/stripe.json) declares Products and explicit prices; application code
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

Terraform's applied active Products and Prices publish the public `ProductSchema` projection
as CDN `catalog/stripe.json`. The separate artifact is admitted after Stripe
resources settle, uploaded through S3 Sync and purged before frontend HTML
publication. The web compiler receives neither Stripe credentials nor live
provider data. Inactive offers are omitted; historical purchase reads can still
resolve their archived Products. A failed publication stops the deployment and
can be rerun through the existing workflow.

The store supports EUR and USD with fixed configured amounts in integer cents.
Every Product declares a `prices` map: a complete `eur`/`usd` pair creates one
native one-time Stripe Price per currency; an explicit empty map means no offer,
never a free offer. Partial currency pairs, nulls, strings, negatives and fractional
cents fail Terraform admission. Mini declares zero in both currencies; Serakki
declares 2400 in both. The native provider
preserves configured zero amounts and replaces immutable Price terms when changed;
replacement creates the new Price before archiving the previous one.

The existing automatic catalogue generator reads the applied Price IDs, currencies
and amounts into each Product's required `prices` array. Publication waits for
both Product and Price settlement. [`PriceSchema`](schema/PriceSchema.ts) admits
only these public fields; a published offer contains both currencies with distinct
Price IDs, or an empty array for an unpriced Product. Missing amounts never default
to zero. There is no manually maintained second catalogue, live browser Price
lookup, automatic currency conversion or Mini-specific pricing branch. Historical
ownership admission omits current offer prices entirely: a past purchase remains
readable even when today's offer is absent or changes.

Both editions explicitly declare native `tax_code: txcd_10201000` (downloaded
video games, one-time purchase with permanent rights). Terraform applies that
classification before Checkout; Managed Payments remains under the Stripe account
policy instead of being disabled to bypass eligibility. Tax codes are not part of
the public offer DTO.

The two current Products are applications: `serakki-mini` and `serakki`. Each
declares its included base content in `metadata.pack`; additional content uses
the `serapack` kind. Studio belongs to the `serakki` application license and has
no separate Product. [Product scope](../../PRODUCT.md) owns what each edition grants.

Each Product declares named `discounts` and one `discount` key, or `null` for the
regular price. Terraform prepares native Coupons at stable `license/discount`
addresses, scoped to that exact applied Product ID. Serakki defines Early Birds
75% and Early Access 25%; Early Birds is currently selected. Both base currencies
are 2400 cents, so those offers are 600 and 1800 cents respectively. Changing the
selector preserves Product, Price and license identities. Undefined selectors,
blank names and nonnumeric, noninteger or out-of-range percentages fail admission.

Publication waits for Products, Prices and Coupons. The public DTO includes only
the selected applied Coupon's ID, name and percentage, or explicit `discount: null`;
its Price amounts remain the regular amounts. `stripe_discounts` exposes all
prepared native Coupon IDs. A future paid Checkout must select that trusted
server-configured coupon automatically. The first implemented Checkout accepts
only Mini with an explicit zero Price and no discount; callers supply neither
Price IDs nor Coupons.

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
ownership: a free application requires a completed zero-cost order.

The current [`LicenseSchema`](schema/LicenseSchema.ts) proves permanent application
or serapack ownership. Its pack identifies the included base content, not the whole
application's feature set. Historical admission omits both current prices and
discounts. Ownership evidence is the same for a discounted or regular purchase;
the synchronizer does not interpret the application's capabilities. Session creation
time is not payment completion time.

`0004-stripe-license` prepares `stripe_license(customer, product, license, at, state)`.
Each row records one processed Customer/Product outcome; the latest `at` owns the
current recorded outcome for that pair, while older rows retain our processing
history. The database generates `at` with `clock_timestamp()` at insertion.
`license` is required and nonblank, has no default and references no local catalogue;
the writer must explicitly supply the Stripe code or an explicit diagnostic
placeholder when metadata is missing. Unknown products and codes remain recordable.
[`LicenseStateSchema`](schema/LicenseStateSchema.ts) owns `active`, `hold` and `inactive`;
these are recorded outcomes, not an access-policy decision. The Customer foreign key
cascades account-owned history cleanup.

The same Stripe HTTP reader exposes the separate
[`StripeLicenseSource`](service/StripeLicenseSource.ts) capability through
`readOutcomesFx`. It reads every completed one-time Checkout Session, including
unpaid, refunded and lost purchases, and resolves all purchased Product IDs in
the existing bounded batches. Zero-cost completed orders need no PaymentIntent.
Unlike the existing ownership projection, recording accepts unknown, archived,
service and differently tagged Products without checking the public catalogue or
requiring presentation metadata. Missing or blank `metadata.license` becomes the
explicit diagnostic code `unknown`; nonblank codes retain their exact bytes.
Malformed or missing purchase/Product evidence fails the complete read rather
than producing a partial observation. The whole read retains the 15-second
HTTP timeout and abort behavior.

Payment evaluation is shared with the current ownership reader: any refund or
current lost dispute produces `inactive`; open disputes/inquiries produce `hold`;
valid zero-cost, clean, won, prevented or closed-inquiry purchases produce `active`.
Completed but unpaid purchases are recorded as `inactive`, not granted access.
[`resolveLicenseOutcomesFn`](fn/resolveLicenseOutcomesFn.ts) combines all purchases
for each native Product: `active` wins over `hold`, which wins over `inactive`.
Another valid purchase therefore preserves the same Product's outcome.

[`syncStripeLicensesFx`](fx/syncStripeLicensesFx.ts) is the prepared common refresh
operation. It acquires `SELECT FOR UPDATE` on the existing `stripe.customer`
binding **before calling Stripe**, holds that lock through the complete read and
history insertion, then commits. A second refresh of the same Customer waits
before its own Stripe read; other Customers can proceed independently. Unmapped
Customers fail before HTTP. Current Product outcomes are appended in one SQL
statement with database-generated timestamps. Previously recorded Products absent
from the complete fresh read receive an `inactive` observation. Every successful
refresh records our observation, even if unchanged; no event-ID receipt or raw
event/snapshot is stored. Provider or SQL failure rolls back the entire refresh,
preserves the previous history and releases the lock. SQL errors expose only the
ordinary sanitized Stripe failure. The signed webhook invokes this same operation;
existing live ownership reads remain independent of the recorded history.

[`stripeCheckoutFn`](serverfn/StripeServerFns.ts) creates a hosted Mini Checkout
through the existing authenticated, rate-limited, `no-store` cloud admission.
The strict request accepts only `serakki-mini`, EUR/USD and an opaque attempt UUID.
SQL selects the admitted account's Customer. Terraform supplies the applied offer
snapshot as server-only `SERAKKI_STRIPE_OFFERS`; the browser supplies no Customer,
Price, amount, Coupon or return URL. Missing, ambiguous or nonzero Mini offers fail
closed before Stripe. The account, environment, Product, currency and attempt key
produce one idempotency key, retained across bounded HTTP retries. Creation never
writes a license. A free completed Session has no PaymentIntent and uses the same
shared purchase reader as paid orders.

[`/api/stripe/webhook`](../@routes/api/stripe/webhook.ts) is a public protocol route,
independent of browser cookies and Origin checks. It bounds the body to 1 MiB and
verifies the exact raw bytes against `STRIPE_WEBHOOK_SECRET` with constant-time
HMAC comparison and five-minute timestamp tolerance before decoding JSON. Multiple
v1 signatures support Stripe's secret-rotation delivery format. Terraform owns the
native workspace endpoint, its pinned API version and sensitive signing secret;
the secret enters only the Function runtime, never public output or compilation.

This first phase subscribes to `checkout.session.completed`,
`checkout.session.async_payment_succeeded` and
`checkout.session.async_payment_failed`. A verified event selects only its existing
mapped Customer. Unknown Customers, unrelated events and non-payment Sessions are
acknowledged without creating a binding or querying Stripe. The event's payment
and item data never decide a license: synchronization acquires the Customer lock
before reading a complete fresh Stripe snapshot. Success is acknowledged after SQL
commit; transient/provider/SQL failures return 503 for Stripe retry. Duplicate and
out-of-order events refresh safely and append another processing observation; no
receipt table or raw event archive is involved. Refund and dispute subscriptions
remain a later phase; live ownership already observes those changes independently.

Hub's Free tab offers Mini with an explicit EUR/USD selection and redirects only
to an admitted `https://checkout.stripe.com` URL. Its command belongs to the current
account document, blocks repeated same-tick clicks and suppresses retired redirects.
Checkout returns to the Free catalogue; both completed and cancelled return markers
invalidate the document's presentation cache and mounted Atom. The marker grants
nothing: refreshed ownership still comes from the authenticated Stripe reader.

The full-game paid Checkout, application capability gates and SQL-backed access
reads remain separate work. Ownership and public catalogue projections do not yet
authorize Game, Studio, premium media or cloud sync. API failures expose no Stripe
response bodies, credentials or Customer details.
