# Products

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

Native Mini distributions contain one default bundled game. Their immutable Mini build mode restricts discovery and direct loading to `game/default/`, ignores additional games and external registrations, and rejects registration changes. Mini exposes neither My Games nor its shortcut; direct My Games navigation returns to the main menu. Serapacks carry no application target: the bundled slot determines playable content independently of its package ID. Manually replacing those bundled files is outside this product restriction.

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

## Distribution

Steam is the supported distribution channel for Serakki and Serakki Mini.
The full desktop purchase includes its base world, Mini and local Studio.
Separately priced DLC remains a separate offer. Mini is the free desktop edition.

The public website serves product information, guides, support and legal pages.
Its interactive Board, production and Studio examples use temporary sessions.
Earlier desktop playtest copies are governed by the terms that accompanied them.
See [EULA.md](EULA.md).

## Presentation and brand

Do not use eyebrow/overline labels or the word "little" in Serakki product or
marketing copy.

The owner reports no registered trademark for Serakki. Do not use the ® symbol
or claim registration or trademark availability without verifying the actual status.
