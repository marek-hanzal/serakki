# Products

This document records agreed product scope. [Architecture](ARCHITECTURE.md)
describes the current technical implementation.

## Serakki Mini

Serakki Mini includes the Mini application and the official Serakki Mini game
content. The application runs only that content. It does not run community games,
other serapacks or DLC, and does not provide Studio functionality.

Mini is a complete game. Internally we call it the demo; its player-facing name
is **Serakki Mini**.

The exact official-content restriction is a product requirement awaiting
implementation. Current [runtime admission](src/game-directory/fx/admitGameRuntimeFx.ts)
checks `mini`/`game` compatibility, not content identity or origin.

## Serakki

**Serakki**, without any qualifier, means the full game.

Owning Serakki provides:

- The full base Serakki game content.
- **Studio**, the game's authoring tools.
- The ability to acquire free DLC released for Serakki.
- The ability to purchase paid DLC released for Serakki.
- The ability to play community serapacks.

Studio is the product name for the authoring tools. DLC is additional game
content; paid DLC is purchased separately from Serakki.

## Features

Native Stripe Product Features express the included capabilities. Mini provides
`mini` and `desktop-mini`; Serakki provides `serakki`, `studio` and
`desktop-serakki`. Each desktop Feature grants downloads of its own edition and
is included by default. Studio is not sold separately.
One-time purchases produce our current per-account entitlements from these native
attachments. Open and won disputes retain access; a final lost dispute or any refund invalidates
that purchase. Only currently granted Features are stored as entitlements. Another valid source may
still grant the same Feature. This model does not require subscriptions.
These are product rights; full runtime capability enforcement remains separate
from the current Hub ownership presentation.

## Prices

Prices are fixed independently in EUR and USD. All purchases of an edition grant
the same product regardless of its current promotion.

| Product or phase | EUR | USD |
| --- | --- | --- |
| Serakki Mini | 0 | 0 |
| Serakki: Early Birds, 75% off | 6 | 6 |
| Serakki: Early Access, 25% off | 18 | 18 |
| Serakki: regular price | 24 | 24 |

Early Birds is the current promotion. Early Access follows later; the regular
price applies after promotions end. [`infra/stripe.json`](infra/stripe.json)
declares regular prices and named `discounts` for each product. Its `discount`
field selects the current automatic discount by key, or `null` for the regular
price. Changing the selection switches the offer for new Checkout Sessions and
preserves ownership from completed purchases.
