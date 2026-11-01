# Products

<!-- @PLAYTEST Serakki prices in infra/stripe.json are temporarily zero with discount:null. Restore 2400 and select a promotion for paid access; Mini stays free. -->

This document records agreed product scope. [Architecture](wiki/_internal/engineering/architecture.md)
describes the current technical implementation.

## Serakki Mini

Serakki Mini includes the Mini application and the official Serakki Mini game
content. The application runs only that content. It does not run community games,
other serapacks or DLC, and does not provide Studio functionality.
The bundled CLI remains functional when invoked directly. Its installation and
shell completion controls are hidden from Mini Settings.

Mini is a complete game. Internally we call it the demo; its player-facing name
is **Serakki Mini**.

Hosted Game admits Mini only from its exact configured public origin and `serakki-mini` identity. Native Mini distributions contain one default bundled game. Their immutable Mini build mode restricts discovery and direct loading to `game/default/`, ignores additional games and external registrations, and rejects registration changes. Mini exposes neither My Games nor its shortcut; direct My Games navigation returns to the main menu. Serapacks carry no application target: the bundled slot determines playable content independently of its package ID. Manually replacing those bundled files is outside this product restriction.

## Serakki

**Serakki**, without any qualifier, means the full game.

Owning Serakki provides:

- The full base Serakki game content.
- The complete Serakki Mini adventure.
- **Studio**, the game's authoring tools.
- The ability to acquire free DLC released for Serakki.
- The ability to purchase paid DLC released for Serakki.
- The ability to play community serapacks.

Studio is the product name for the authoring tools. DLC is additional game
content; paid DLC is purchased separately from Serakki.

## Software licence and supplementary hosting

The base Serakki purchase licenses the full desktop Game, its included Studio and
the acquired game content. It provides the capabilities listed above; it does not
include separately priced DLC or promise that future content will be released.

Where offered, browser play, cloud saves and hosted Studio storage supplement
that licence without an additional charge. There is no separate cloud purchase
or subscription. Hosting without an additional fee does not make paid Serapacks
free: the same content entitlement applies whichever runtime the player uses.
Hosting is subject to the Terms of Service, reasonable resource limits, abuse
controls and service-closure conditions. It is not a promise of unlimited storage
or transfer, or cloud operation for the lifetime of the software licence.

Mini itself is free on desktop and, while offered, in the browser. Its hosted
functions have the same supplementary status. Ending hosted access does not, by
itself, end lawful use of an already obtained desktop copy of either edition.
Refunds, withdrawal and lawful licence termination retain their separate effects.
The free playtest and its hard reset remain governed by the Playtest Terms.

The offer, checkout and player-facing descriptions must communicate this scope
before purchase. These commercial distinctions do not exclude mandatory consumer
rights or, by themselves, establish a withdrawal exception for browser use.

## Features

Native Stripe Product Features express the included capabilities. Mini provides
`mini`, `serapack-mini` and `desktop-mini`; Serakki provides `serakki`,
`serapack-serakki`, `mini`, `serapack-mini`, `studio` and `desktop-serakki`.
Serakki's Mini Features include its adventure without a separate Mini claim.
Runtime Features (`mini`, `serakki`) authorize their application, content Features authorize their exact
official serapack, and `studio` authorizes authoring. Hosted official content
requires both its runtime and content Features; community content requires the
full runtime. Other official packs use `serapack-<projectId>`; Mini maps its
`serakki-mini` project to `serapack-mini`. Each desktop Feature grants downloads of its own edition and
is included by default. Studio is not sold separately.
One-time purchases produce our current per-account entitlements from these native
attachments. Payment disputes, including a final lost chargeback, do not by themselves remove
access or terminate the licence.
Successful partial refunds retain the purchase. Pending and failed refunds do not
remove access. A successful full refund cancelling a purchase ends rights from
that purchase only. Only currently granted Features are stored as entitlements. Another valid source may
still grant the same Feature. This model does not require subscriptions.
Hosted Game checks live SQL before protected manifest reads and directory-grant issuance or renewal. Studio checks before entry and private file/media grants. Save grants require the corresponding runtime; shared account preferences require only account admission. Already issued grants keep their existing expiry. Desktop downloads check the current `desktop-mini` or `desktop-serakki` SQL Feature before issuing a destination. The server records the user, canonical CDN URL and first request's database time once per account/file URL before returning a destination. Repeated requests retain that original record and recheck the current entitlement. Mini uses its public CDN object; Serakki receives an exact-file one-hour signed URL.

## Prices

EUR is the single commercial currency. Prices are configured in integer euro cents. All purchases of an edition grant
the same product regardless of its current promotion. Stripe may handle local
currency conversion inside its own payment form; the application configures and
presents its offers only in EUR.

| Product or phase | EUR |
| --- | --- |
| Serakki Mini | 0 |
| Serakki: Playtest | 0 |
| Serakki: Early Access, 25% off | 18 |
| Serakki: regular price | 24 |

During playtest, both editions have explicit zero prices and no selected discount.
Participation is temporary and free, under
[PLAYTEST.md](PLAYTEST.md), with the account reset before Early Access. Playtest,
Early Access and release apply to the whole product, never to individual catalogue
entries. The Early Access discount remains prepared for later. At the
paid transition, Serakki `price` will be changed to 2400 euro cents and the appropriate
discount selected; the regular price applies after promotions end.
[`infra/stripe.json`](infra/stripe.json) declares one current `price` and named
`discounts` for each product. `price: null` means no purchasable offer, while
`price: 0` is an explicit free offer. Its `discount`
field selects the current automatic discount by key, or `null` for the regular
price. Changing the selection switches the offer for new Checkout Sessions and
preserves ownership from completed purchases.

## Presentation and brand

Do not use eyebrow/overline labels or the word "little" in Serakki product or
marketing copy.

The owner reports no registered trademark for Serakki. Do not use the ® symbol
or claim registration or trademark availability without verifying the actual status.

## Deferred Steam intent

Giving a future Steam full-edition owner web Serakki access is agreed intent only.
The linking/integration work is deferred; it is not an available integration or a
current purchase promise and grants no additional access by itself.
