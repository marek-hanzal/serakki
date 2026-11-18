# Serakki Mini

[Steamworks](https://partner.steamgames.com/apps/landing/5475010) · App ID **5475010**.

A complete, self-contained discovery adventure. Lead with curiosity, creatures,
objects and the story; do not present Mini as a restricted merge game or advertise
the full game from its description. Mini plays its own adventure and has no Studio.

## Native platform policy — 2026-10-26

On 2026-10-26 the owner retired native Linux for **both Mini and full Serakki**.
Native distribution is Windows x64 and macOS Apple Silicon; Linux uses the
Windows build through Proton. Mini depot **5475013**, its Linux launch option
and the test-only native Steam Linux Runtime mapping have been removed and the
technical metadata published. Full Serakki's native Linux platform declaration
is also removed; its shared content depot is not a Linux depot and stays intact.
The owner verified the Windows build through Proton on Obsidian on 2026-10-26.
Proton notes are saved in both Store drafts. This is a publisher support policy,
not a self-assigned Valve Steam Deck/SteamOS compatibility badge.

Web Linux downloads, future native Linux release packaging and the two production
AppImages are retired. Win/Mac installers stay unchanged. Existing Steam build
**26199817** remains the candidate; historical manifests are not erased by depot
configuration removal. No new upload, Coming Soon or review submission accompanies
this change. Evidence: `.out/linux-retirement-20261026/`.


## Copy

- [Short description](short-description.en.txt): English, plain text.
- [About this game](about.en.txt): English, Steam BBCode.
- Status: initial English copy saved as an unpublished Steamworks draft on
  2026-10-21; both fields match these files after reload (short description: 253 characters).

Sources: [product scope](../../PRODUCT.md),
[current public story](../../@web/src/site-home/constant/homeProductFacts.ts),
[authored Mini project](../../project/serakki-mini/project.json).

## Initial Steam delivery configuration — 2026-10-24

The owner authorized preparing Mini's Steam infrastructure for the coordinated
0.6.0 build. [SteamPipe input and handoff](steampipe/README.md) record the exact
three platform roots and launch paths. The OS-specific depots **5475011 / 5475012 /
5475013** are included in all four existing packages **1888982–1888985**. Default
Windows, macOS and Linux launch options pass **--steam**, with no branch or DLC
restriction. macOS launches the full `.app` bundle. The installation directory
remains **Serakki Mini**.

The depot/launch configuration is published and verified after reload. It does
not publish the Store draft or activate a build. Mini **0.6.0**, source
**42007c8bbb8ec38469c9f61c35e00f652ca12135**, is now uploaded as Steam Build
**26187150** with all three depots. Full payload bytes, modes and bundle links
matched the producing build's frozen manifest; SteamPipe Preview and actual
upload succeeded. With explicit owner approval, the first build was assigned to
`default` to unlock branch creation, then the same build was activated on `test`
(**Internal Mini 0.6.0 testing**). Both assignments persisted after reload. The
test branch has no separate password; pre-release application ownership still
controls access. Receipt: `.out/steam-mini/upload-060/receipt.json`.

Actual Steam-installed 0.6.0 gameplay and Windows/Linux runtime QA remain open.
Steam's configured-build and five-minute app-playtime checklist rows are now
checked; this aggregate app playtime is not proof of this build's installation
or runtime behavior. The actual Windows payload's static dependency scan identified no
required VC++, .NET or legacy DirectX redistributable; installation/runtime proof
is still separate. The source/export/build and signing work is owned by the
integration and signing chats. Subsequent `argc game release` runs now preview/upload
Mini to **test** using the same packaging outputs; the canonical AppBuild fixes
SetLive test. Explicit `--live` instead uploads a derived input with SetLive empty
and uses Publisher API to activate/verify the fresh BuildID on `default`, leaving
`test` unchanged. Both modes package identically; only live mode needs the local
publisher credential. The first 0.6.0 upload used a separate frozen input under `.out/`.
No Coming Soon, review submission or game release was performed.

## Art and capture brief

Put final exports in `assets/`; [shared dimensions and filenames](../README.md#graphics-per-product).
Keep the pink/gold/purple Serakki identity and the full **Serakki Mini** title
readable. Mini should feel like an invitation into a curious story. Use its own
adventure imagery rather than Studio, production UI from the other game, or generic
fantasy scenery that implies a different kind of game.

Existing sources:

- [Mini logo/hero](../../project/serakki-mini/image/z4meqyk32iy2mivhfrr00h2s.avif): 1550 × 1014, transparent illustrated branding; reference for the title treatment.
- [Mini icon](../../project/serakki-mini/artwork/droxjgcidk1lnnvodlwuog11.avif): 1254 × 1254; reference for edition-specific icons.
- [Scenario notes](../../project/serakki-mini/scenarios/README.md): navigation aid for planning captures; those development snapshots are not a played save.

Capture targets, in page order:

1. The opening Board and backpack: show what the player can manipulate.
2. A clear early object interaction, with a visible consequence.
3. Creatures reacting or moving in a real play session.
4. An early location beyond the starting area.
5. The gallery: discovery and environmental details.
6. The observatory: a contrasting puzzle scene.
7. The garden/shrine: another visual mood, without its solution.
8. The library: a later glimpse that avoids revealing the ending.

Verify each shot exists in the selected build and is visually distinct. Avoid the
finale, solution-revealing item arrangements and plot text. Description media
should illustrate trying objects together, the living world and exploration.
The first trailer should demonstrate those actions immediately and work muted.

## Next

- [x] Save both English descriptions and reopen them to verify persistence.
- [ ] Finish the complete store/library/icon set, including background and Mac icon.
- [ ] Capture the planned gameplay images, loops and trailer with a representative poster.
- [ ] Review the full unpublished page for pacing, spoilers and edition consistency.
