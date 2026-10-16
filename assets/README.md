# Serakki application icon

`icon-original.png` is the untouched approved 1254 × 1254 generator output with native transparency. All smaller PNGs and the multi-resolution `favicon.ico` are derived from it without cropping or changing the artwork.

Sizes: 16, 32, 48, 64, 128, 180 (Apple touch), 192, 256, 512 and 1024 pixels. ICO contains 16, 32, 48 and 256 pixel frames.

Native assets use `assets/icon-512.png` for the Electron window and `electron/resources/icon.png` as the 1024 px desktop packaging source for macOS, Windows and Linux. Keep those copies synchronized when replacing this source. The launcher uses the separate `assets/hero.png`.

Website preparation generates `media/favicon.ico` from the authored `game/serakki-web` Icon resource. Native builds stage the window icon and launcher hero at `/icon-512.png` and `/hero.png`; cloud builds never stage them. `public/` contains only web inputs. No manifest icons are generated.
