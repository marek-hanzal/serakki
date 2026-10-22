# Stripe products, Customers and ownership

Paid market admission belongs to the sandbox Radar Block rule and Terraform's
[`tax-country list`](../../infra/README.md#managed-payments-market-restriction).
The plan-time [`reader`](script/readTaxCountries.ts) and
[`coverage policy`](fn/readStripeTaxCountriesFn.ts) admit published coverage for a
Czech seller, excluding conditional Serbia. Checkout's final billing country owns
the decision; browser geolocation does not. Existing purchases and free claims
keep their existing entitlement flow. Live activation remains separate #886 work.

The applied native list items also publish `countries` on public/server offers.
Paid checkout requires a listed billing country before any Stripe request; missing
market configuration fails closed. The account-page selector uses
`Intl.DisplayNames` and `Intl.Collator` in the checkout's English locale, with no
country-name dictionary or request-time Radar lookup. The existing Studio floating
search picker indexes English, Czech and browser-locale Intl names through the
shared Fuse owner. An explicit browser-locale region may prefill the first
selection when supported; no IP lookup or inferred region is used. Free offers skip this step.
The selected country joins the attempt identity and prefills the mapped Stripe
Customer before Session creation. This is an editable default, not a Session-bound
country lock: Stripe reads the mutable Customer when its form loads, and Link or
another checkout may supply newer details. The final address inside Stripe remains
authoritative. A stale/unsupported selection returns a typed country-unavailable
response before Customer mutation; generic card declines are never relabelled.

<!-- @PLAYTEST At the paid transition replace the temporary Serakki zero prices and select a promotion; retain generic zero-cost Checkout support. -->

Stripe owns product definitions and completed purchases; Terraform publishes
the public offer snapshot. Terraform's
[`infra/stripe.json`](../../infra/stripe.json) declares Products and explicit prices.
[`configuredOfferDefinitions`](config/configuredOfferDefinitions.ts) is the sole application import of that
authored file: it validates the public pricing fields and provides reusable, compiled
offer presentation through `readConfiguredOfferFn`, in EUR. It selects only
the configured named discount and shares Checkout's integer-cent rounding. Missing,
inactive and explicitly unpriced offers produce no purchasable display; an invalid
discount selector fails configuration admission. This projection contains no native
Stripe IDs and grants no access. Changing it requires a web rebuild; native Checkout
continues to use the separately applied server offer and Coupon.
Playtest, Early Access and release describe the whole product and are absent from
individual offer DTOs and Checkout policy. Active Products with explicit prices
are available; explicit unpriced offers reject new Checkout with product-unavailable.
SQL stores the unique account-to-Customer binding
in `stripe(user, customer)`. The [`entitlement`](../entitlement/README.md) domain owns
the current account/Product/Feature projection. Reading an account without a binding
returns no entitlements and creates no Customer.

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

EUR is the sole commercial currency. Every Product declares one scalar `price`
in integer euro cents: `2400` means €24.00, `0` is free, and `null` means no offer.
Missing, string, negative or fractional values fail configuration admission rather
than becoming free. Mini and Serakki both have `price: 0` during playtest.
Terraform creates one native EUR Price per priced Product at
`stripe_price.license["<license>"]`; immutable term changes create its replacement
before archiving the old Price.

The catalogue publishes one `price` object containing the applied native ID and
regular `amount`, or `price: null`. The application contract has no currency field,
array or selector. Locale may change formatting, never the commercial currency.
Publication waits for Product, Price and Coupon settlement. No legacy configuration
reader or migration is supplied. Existing native purchase evidence remains separate
from today's offer and is not relabelled by the catalogue.
Completed external or already-created Checkouts still synchronize ownership normally.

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
addresses, scoped to that exact applied Product ID. Serakki defines the Early Access
25% discount for later use. During playtest, Serakki has explicit
`price: 0` and `discount: null`, just like Mini. The paid transition
will replace those base prices with 2400 cents and select the appropriate
discount, yielding 1800 cents. Changing the
selector preserves Product, Price and license identities. Undefined selectors,
blank names and nonnumeric, noninteger or out-of-range percentages fail admission.

Publication waits for Products, Prices and Coupons. The public DTO includes only
the selected applied Coupon's ID, name and percentage, or explicit `discount: null`;
its Price amounts remain the regular amounts. `stripe_discounts` exposes all
prepared native Coupon IDs. Checkout automatically applies that trusted selected
Coupon; callers supply neither Price IDs nor Coupons. The final amount after the
Coupon selects free or paid behavior, including a 100% discount on a priced offer.

[`readHttpStripeCatalogFx`](fx/readHttpStripeCatalogFx.ts) reads this static JSON
with ordinary credential-free fetch. Strict DTO admission keeps native/private
Stripe fields out of presentation. There is no live public product-catalog RPC
or API-process product cache. [`createStripeEntitlementSourceFx`](fx/createStripeEntitlementSourceFx.ts)
retains only bounded live purchase and historical Product reads.

[`StripeEntitlementSource`](service/StripeEntitlementSource.ts) reads every completed
one-time Checkout Session for one mapped Customer, including unpaid, refunded and
disputed purchases. Session pages expand payment/charge evidence and the first item
page; truncated items continue from their last expanded ID. Unique native Product
IDs resolve in batches of at most 100, without active/catalogue filters. Each must
resolve exactly once. Native Product Features are read once per unique Product,
with pagination; inactive Features grant nothing. No native Active
Entitlements or technical subscription is created.

The complete reader retains its 15-second timeout and abort behavior. Missing,
duplicate, malformed or unavailable purchase/Product/Feature evidence fails the
whole read. Unknown, archived and differently tagged Products remain observable,
independent of public offers. `metadata.license` supplies the readable product code;
missing/blank codes become explicit `unknown`. Native active Feature lookup keys remain independent of local catalogue enums.
[`PurchasedProductSchema`](schema/PurchasedProductSchema.ts) returns each Product ID,
required readable code and its currently granted `features` array. A Product without
grants remains observable with an empty array; no synthetic Feature is generated.

Partial refunds retain the purchase. Only a full successful refund cancels its
purchase-derived grants; pending, failed, cancelled or action-required refunds do
not. When the Charge reports its full amount refunded, the reader completes its
charge-bound native Refund pages, validates exact identity and currency and sums
only successful amounts. Missing, duplicate or malformed refund evidence fails the
complete read. This full-refund flow represents cancellation of that purchase, not
a price reduction that leaves it in force; support must assess an exceptional
compensation on its actual legal basis. Payment disputes never by themselves
remove grants, including a final `lost` chargeback. No dispute status or temporary
withdrawal of funds is licence-termination evidence, so the purchase reader does
not fetch dispute pages. An unpaid order grants nothing. Completed zero-cost orders
need no PaymentIntent. Purchase outcomes are transient reader evidence; no state is stored or returned. A valid second purchase
preserves the Product's active native Features even if another purchase was fully
refunded. Every observed Product remains in the snapshot, including those with no grants and those absent from the public catalogue.

[`syncStripeEntitlementsFx`](fx/syncStripeEntitlementsFx.ts) is the one shared
standalone refresh for webhook and manual reconciliation. `SELECT FOR UPDATE` locks
the existing Customer binding **before Stripe I/O**. Only after the complete read
succeeds does the same transaction delete that Customer's Product rows, cascade their
entitlements and insert the fresh parents and granted children. Both tables carry
required `user` and `customer`, with composite FKs enforcing the mapping and parent
identity. Empty results clear the set. Readers see the old or new committed snapshot,
never a cleared gap. Source or SQL failure rolls back the complete change.
A second refresh waits before its own Stripe read; other Customers remain independent.
There is no persisted payment-state mirror, raw event archive or event-ID receipt table.
For prepared Checkouts, the native reader passes each verified completed order to
[`PurchaseContracts`](../purchase-contract/service/PurchaseContracts.ts) before
publishing its licence projection. This same path handles webhook and manual
refresh, including zero claims. Private documents are original purchase evidence,
not a second authority for current access. Existing unrelated/unprepared native
orders remain observable without fabricating retrospective consent or contracts.

Terraform declares native `stripe_entitlements_feature` resources and exact
`stripe_product_feature` attachments. Mini grants `mini`, `serapack-mini` and
`desktop-mini`; Serakki grants `serakki`, `serapack-serakki`, `mini`, `serapack-mini`,
`studio` and `desktop-serakki`. Full Serakki includes the Mini adventure without
a separate claim. Desktop grants cover only their own
edition. Assignment changes affect the next complete
synchronization; deploying Features alone does not refresh existing accounts.

[`stripeCheckoutFn`](serverfn/stripeCheckoutFn.ts) creates one-time Checkout through
existing authenticated, rate-limited, `no-store` cloud admission. The strict request
accepts a Product code, an opaque attempt UUID, the exact paid consent and the
selected paid billing country. EUR is server-owned.
SQL selects the admitted account's Customer. Terraform supplies the applied offer
snapshot as server-only `SERAKKI_STRIPE_OFFERS`; the browser supplies no Customer,
Price, amount, Coupon or return URL. Missing or ambiguous offers and nonzero Mini
prices fail closed before Stripe. Unpriced offers return a typed
product-unavailable rejection (HTTP 409) before any Stripe request, independently
of the browser's catalogue freshness. Final-zero offers use `ui_mode: elements`,
Managed Payments and automatic tax disabled, with no invoice creation. Paid offers
use `ui_mode: embedded_page`, Managed Payments enabled and
`redirect_on_completion: never`. Managed Payments requires invoice creation for paid
sales, so that flow leaves the parameter under Stripe's control. Paid Sessions
supply `branding_settings` for the Hub's dark purple background,
pink action color, Inter font and rounded controls. Final-zero Elements Sessions
omit branding because that UI mode does not accept the parameter. Stripe owns the
embedded iframe and Link appearance; host-page CSS does not style their internals.
Managed Payments retains the Link payment panel's light surface and green action
even when the surrounding Checkout uses the supplied branding.
Terraform supplies `SERAKKI_CHECKOUT_POLICY` from `infra/stripe.json`'s `checkout`
block and workspace legal URLs. The published offer carries the same text for
an initially unchecked checkbox on our checkout page. Final-positive requests
must confirm that exact current text before any Stripe creation call; acknowledgment
and its SHA-256 are retained in Session metadata and checked against the frozen
draft during shared synchronization. Final-zero Elements omit this step and
complete silently. The text preserves any broader Stripe/Link rights. Managed
Payments rejects native `custom_text`; our requests send neither that parameter
nor native `consent_collection`. Stripe/Link retains its own checkout terms.
Before a client secret is returned, the server prepares a private Session-keyed
copy of the offer, checkbox text and canonical Terms/EULA (plus Playtest Terms for
free claims). Policy and document hash join request idempotency, so changed terms
cannot reuse differently worded creation bytes. A preparation failure permits
retry of that attempt, never a second charge. Settlement reads those original
bytes, not whichever legal documents happen to be deployed later.
The Customer, environment, Product, Price, selected Coupon, amount, UI and
attempt produce one idempotency key. Request bytes and the integration tag remain
identical across bounded retries and repeated submission of the same attempt.
New Sessions explicitly request EUR and response admission verifies that integration
currency, the exact Customer, subtotal, Coupon discount,
UI and Managed Payments mode before returning transient `clientSecret`, `publicKey`
and Session ID to that account. Creation never
grants an entitlement. Managed Payments owns any local currency presentment and
conversion inside Stripe; the application neither selects nor overrides it. Its
required Adaptive Pricing is not disabled. A free completed Session has no PaymentIntent and uses the same
shared purchase reader as paid orders.

[`/api/stripe/webhook`](../@routes/api/stripe/webhook.ts) is a public protocol route,
independent of browser cookies and Origin checks. It bounds the body to 1 MiB and
verifies the exact raw bytes against `STRIPE_WEBHOOK_SECRET` with constant-time
HMAC comparison and five-minute timestamp tolerance before decoding JSON. Multiple
v1 signatures support Stripe's secret-rotation delivery format. Terraform owns the
native workspace endpoint, its pinned API version and sensitive signing secret;
the secret enters only the Function runtime, never public output or compilation.

Terraform subscribes to the three Checkout settlement events, `charge.refunded`,
`refund.created/updated/failed`, and dispute created/updated/closed/funds-withdrawn/
funds-reinstated events. A verified payload selects only an existing mapped Customer;
dispute/refund events may resolve that immutable identity through a native Charge
or PaymentIntent read. These identity reads do not evaluate purchases. Non-payment
Sessions, unrelated events and unmapped Customers are acknowledged without creating
a binding. Event payment/item/state fields never grant or revoke access.
Success is acknowledged only after the locked refresh commits; transient/provider/SQL
failures return 503 for retry. Duplicates and out-of-order events reread current truth
and atomically replace the same snapshot.

Hub reads account-scoped SQL entitlements through authenticated `no-store` admission,
with no Stripe requests. Its private document cache retains successful ownership
presentation for thirty seconds. Manual Refresh calls the same Stripe synchronizer,
then returns the current SQL projection into the same ownership cache and refreshes CDN presentation.
Synchronization failure preserves the previous SQL snapshot. A read failure after
commit remains retryable and seeds no browser value; it does not roll back the
completed synchronization. The shared verified-user request budget applies to manual refresh.

[`Checkout`](../my/ui/Checkout.tsx) presents the single EUR offer without currency state or selection. One mounted
Atom owns creation, [`completeBrowserCheckoutFx`](fx/completeBrowserCheckoutFx.ts)
and reconciliation. Stripe.js loads lazily from its pure entrypoint. Elements
verifies the exact Session and zero total before confirming without mounting a form.
Paid Checkout mounts the native embedded page in the dedicated `/my/serakki/checkout` account page. SDK initialization
is bounded to twenty seconds; paid form entry waits for native completion. Leaving or changing selection
cancels the operation, destroys the embedded page and discards late instances and
callbacks. A failed post-confirmation refresh can repeat reconciliation only.
Completed return URLs also reconcile and accept the returned SQL projection; cancelled returns only
invalidate presentation. Neither a callback nor URL marker grants access.
Application capability gates remain separate work. Hub ownership
and public offers do not authorize Game, Studio, premium media or cloud sync. API
failures expose no provider bodies, credentials or Customer details.
