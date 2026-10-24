# Serakki application icon

`icon-original.png` is the untouched approved 1254 × 1254 generator output with native transparency. All smaller PNGs and the multi-resolution `favicon.ico` are derived from it without cropping or changing the artwork.

Sizes: 16, 32, 48, 64, 128, 180 (Apple touch), 192, 256, 512 and 1024 pixels. ICO contains 16, 32, 48 and 256 pixel frames.

Native assets use `assets/icon-512.png` for the Electron window and `electron/resources/icon.png` as the 1024 px desktop packaging source for macOS, Windows and Linux. Keep those copies synchronized when replacing this source. The launcher uses the separate `assets/hero.png` in Game mode and `assets/mini-hero.png` in Mini mode until the selected package's Hero is ready.

`mini-hero.png` is the approved 1549 × 1015 transparent Mini wordmark with one unicorn. Its exact PNG bytes also supply the Mini project's Image `z4meqyk32iy2mivhfrr00h2s` through the canonical Studio replacement pipeline. Keep this bootstrap fallback and that authored Hero visually synchronized; the full Serakki Hero and application icons have separate ownership.

Website preparation generates `media/favicon.ico` from the authored `game/serakki-web` Icon resource. Native builds stage the window icon and launcher fallbacks at `/icon-512.png`, `/hero.png` and `/mini-hero.png`; cloud builds never stage them. `public/` contains only web inputs. No manifest icons are generated.
