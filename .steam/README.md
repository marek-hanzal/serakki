# Steam content

Working content for the two Steam pages. **Store content stays in draft; do not
publish it, submit for review, enable Coming Soon, release the game or change
pricing without explicit owner approval.** Steam upload and branch activation
are separate delivery operations. Current module builds produce local artifacts;
[release preparation](../wiki/_internal/engineering/development.md#release-preparation)
and Steam delivery automation are not restored.

The goal is a complete, polished presentation, including useful optional assets.
The tables below are a production brief, not a claim that the files exist.
Specifications checked against Valve's documentation on **2026-10-21**.

| Page | App ID | Content |
| --- | --- | --- |
| Serakki Mini | 5475010 | [Copy, art direction and capture list](serakki-mini/README.md) |
| Serakki: Choose the Path | 5475020 | [Copy, art direction and capture list](serakki/README.md) |

Public Serakki branding describes the ecosystem. The full game's Steam page
describes **Serakki: Choose the Path**, including its choice of three civilizations.
The public website's OG artwork is a separate surface and stays unchanged.
Product inclusions follow [PRODUCT.md](../PRODUCT.md); gameplay and voice also
draw on the current [public copy](../@web/src/site-home/constant/homeProductFacts.ts).
This directory owns Steam presentation, not product scope or a release schedule.

Platform policy since **2026-10-26**: both editions ship native Windows x64 and
macOS Apple Silicon builds only. On Linux, use the Windows version through Proton.
Do not advertise a native Linux depot/download or self-assign Valve's SteamOS/Deck
compatibility rating. Proton text is saved in both Store drafts; technical Linux
platform/depot retirement is separately authorized.

## Files

Each product has `short-description.en.txt` (plain text, at most 300 characters),
`about.en.txt` (Steam BBCode), and an `assets/` directory. Keep final Steam
exports there using the filenames below; keep editable masters in `assets/source/`.
English store copy does not establish English support in a delivered game build.
Source references are not upload-ready exports.

## Graphics per product

Dimensions are **width × height, in pixels**. Use PNG for capsule exports;
use the explicitly specified format for icons and video. Compose each aspect
ratio deliberately and inspect its Steam preview at actual display size.

### Store

| Filename | Steam field | Size | Valve requirement |
| --- | --- | --- | --- |
| `header.png` | Header Capsule | 920 × 430 | Required |
| `small.png` | Small Capsule | 462 × 174 | Required |
| `main.png` | Main Capsule | 1232 × 706 | Required |
| `vertical.png` | Vertical Capsule | 748 × 896 | Required |
| `background.png` | Page Background | 1438 × 810 | Optional; included in our target |
| `screenshot-01.jpg` … | Screenshots | At least 1920 × 1080, 16:9 | At least 5; our target is 8–10 distinct captures |

Capsules contain game art, a readable title and the official subtitle. Keep the
small capsule legible at 120 × 45. Screenshots show real gameplay with its UI;
they do not contain promotional overlays. Review the suitability flags separately.
[Valve: store assets](https://partner.steamgames.com/doc/store/assets/standard),
[capsule rules](https://partner.steamgames.com/doc/store/assets/rules).

### Library

| Filename | Steam field | Size | Valve requirement |
| --- | --- | --- | --- |
| `library-capsule.png` | Library Capsule | 600 × 900 | Required |
| `library-header.png` | Library Header | 920 × 430 | Required; supply our own |
| `library-hero.png` | Library Hero | 3840 × 1240 | Required; artwork without text |
| `library-logo.png` | Library Logo | 1280 wide and/or 720 tall | Required; transparent PNG |

Keep the logo's natural aspect ratio. Hero and logo are separate layers; use
Valve's template to check the hero's central 860 × 380 safe area and the actual
logo placement. Store Vertical Capsule and Library Capsule are different files.
[Valve: library assets](https://partner.steamgames.com/doc/store/assets/libraryassets).

### Community and desktop

| Filename | Steam field | Size / format | Target |
| --- | --- | --- | --- |
| `app-icon.jpg` | App Icon | 184 × 184 JPG, opaque | Required |
| `shortcut.png` | Shortcut Icon | 512 × 512 PNG; 256 × 256 or ICO also accepted | Required |
| `mac-icon.icns` | Mac Icon | ICNS; use a high-resolution master | Include for macOS shortcuts |

Set the small app icon's background deliberately; automatic derivation replaces
transparency with black. [Valve: icons](https://partner.steamgames.com/doc/store/assets/community).

### Description and trailers

| Filename | Planned export | Target |
| --- | --- | --- |
| `about-01.webp` … | 1170 px wide; height follows composition | 3–4 purposeful images per page |
| `interaction-01.mp4` … | 1170 px wide, at most 12 seconds; BT.709 | 2–3 real gameplay loops per page |
| `trailer-gameplay.en.mp4` | 1920 × 1080, H.264 + AAC stereo, 30 or 60 fps | One gameplay-led trailer per product |
| `trailer-poster.png` | 1920 × 1080 PNG, a frame from that trailer | Custom poster/thumbnail source |
| `trailer-studio.en.mp4` | Same video format | Additional Studio demonstration for the full game |

1170 px is Valve's recommended width for description media; it is not a fixed
height requirement. Prefer text-free illustrations with editable English headings
in the description. Keep individual description images below 5 MB and the
description's visual payload below 15 MB. Steam generates the smaller trailer
poster/thumbnail and its microtrailer; those are not separate handcrafted exports.
[Valve: description media](https://partner.steamgames.com/doc/store/page/assets),
[written descriptions](https://partner.steamgames.com/doc/store/page/description),
[trailers](https://partner.steamgames.com/doc/store/trailer).

## TODO

- [x] Identify both apps and prepare initial English copy locally.
- [x] Record current dimensions and a full asset target, including optional fields.
- [x] Save and verify English short/long descriptions in each unpublished page.
- [x] Prepare matching transparent logo drafts and preserve existing artwork sources.
- [ ] Produce distinct, coherent artwork sets; check small-logo readability and hero crops.
- [ ] Capture 8–10 real screenshots, description media and gameplay trailers per product.
- [ ] Upload every finished asset and review the complete page in Store Beta Mode.
- [ ] Complete supported languages, system requirements, tags and support fields from verified facts.
- [ ] Resolve release-stage text, content survey/AI disclosure, Steam account requirements and title consistency with the owner.

Use the dedicated website/social fields for links. Descriptions do not advertise
other games or link to external sites. Do not promise Steam Cloud, achievements,
Workshop, controller support, cross-store entitlements, future DLC or release dates
without a confirmed implementation and product decision. Current web prices and
account offers are not automatically Steam offers.

Save is distinct from Publish. Use **Preview changes in store / Store Beta Mode**
for review; the page and its assets must remain unpublished.
[Valve: editing and previews](https://partner.steamgames.com/doc/store/page).

## Current handoff

Both English descriptions were saved and reloaded successfully on 2026-10-21.
The full game's text was also checked in Store Beta Mode. No publication or review
was requested. Graphics are still in production: each asset README distinguishes
sources, generated drafts and ready exports. The shared file table remains a target.
