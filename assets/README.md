# Native artwork and application icons

The current Serakki and Mini wordmark masters live only in
[`../.pr/brand/`](../.pr/brand/README.md). Native website preparation stages those
PNGs directly as `/hero.png` and `/mini-hero.png`; application mode selects the
launcher fallback until the chosen package's Hero is ready. There are no separate
launcher PNG masters here. Official projects retain required portable AVIF Hero
copies derived from those brand masters, with their existing resource UIDs.

`icon-original.png` is the untouched approved 1254 × 1254 generator output with native transparency. Keep only its required native derivatives: the 512 px window icon here and the 1024 px packaging icon under `electron/resources/`. Unused size variants, the unused ICO and retired banner/social exports are not current build inputs and are not maintained alongside them.

Native assets use `assets/icon-512.png` for the Electron window and `electron/resources/icon.png` as the 1024 px desktop packaging source for macOS and Windows. Keep those required derivatives synchronized when replacing this icon source. The wordmark update does not change this separate application icon.

Website preparation generates `media/favicon.ico` from the authored `project/serakki-web` Icon resource. Native builds stage the window icon and launcher fallbacks at `/icon-512.png`, `/hero.png` and `/mini-hero.png`; cloud builds never stage them. `public/` contains only web inputs. No manifest icons are generated.
