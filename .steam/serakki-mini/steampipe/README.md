# Mini Steam delivery

App **5475010**, installation directory **Serakki Mini**. This is application
delivery configuration, separate from the unpublished Store page. It does not
enable Coming Soon, submit a Valve review or release the game.

## Current candidate — 2026-10-26

Existing **0.6.1-dev.1 / Build 26199817** remains on `default` and `test`.
The owner retired native Linux for both editions. Mini's Linux depot **5475013**,
its OS-specific launch option and the test-only native Linux Runtime mapping are
removed from published application configuration. Linux uses the Windows build
through Proton; no native Linux payload is prepared by future releases. Store
platform declarations remain Windows/macOS. This change does not assign a Valve
SteamOS/Deck rating, rebuild the candidate or start a review/Coming Soon.

The owner verified the Windows build through Proton on **Obsidian** on
2026-10-26. Current evidence: `.out/linux-retirement-20261026/`. The dated 25 October Store
and build review receipts remain in `.out/steam-mini/build-submission-20261025/`.
Historical BuildIDs may still contain Linux manifests; those are not active depot
configuration and are not inputs to the next upload.

## Platform contract

| Depot | Platform | Prepared content root | Steam executable | Arguments |
| --- | --- | --- | --- | --- |
| 5475011 | Windows x64 | `@game/.out/steam/mini/windows/` | `Serakki Mini.exe` | `--steam` |
| 5475012 | macOS Apple Silicon | `@game/.out/steam/mini/macos/` | `Serakki Mini.app` | `--steam` |

Each depot contains the complete application for that platform. All languages
remain selected so that a non-English Steam client can still download the
English game. The Windows launch option selects 64-bit; the macOS editor
disables that selector, and the application's Apple Silicon declaration owns its
supported Mac CPU. Working directories, DLC requirements and branch restrictions
remain empty. Each platform has one default launch option.

Both active depots are included in the four existing packages: **1888982** Developer
Comp, **1888983** Beta Testing, **1888984** the hidden free Store package, and
**1888985** the existing key package. No new package, release-state override or
price change is required.

The [AppBuild input](app_build_5475010.vdf) maps each platform directory's contents
to that depot's installation root. Its paths are relative to this input file.
It fixes **SetLive test**. `argc game release <version>` first
runs it with SteamCMD's **-preview** flag, then uploads/activates the actual
Mini build on **test**. The version and source SHA override its description.
With `--live`, release derives an input under `@game/.out/steam/steampipe/mini/` with
SetLive empty and equivalent content/output paths, then uses that same input for
Preview and upload. This leaves `test` unchanged. Publisher API subsequently
activates the exact fresh BuildID on `public` (Steam `default`) and readback must
confirm it. Missing publisher credentials fail live preflight; ordinary test
delivery requires no API key. Generated logs/cache and sanitized activation
receipts belong under `@game/.out/steam/steampipe/mini/`.

## Release handoff

The shared packager exports complete application trees from the same packaging
run as the website installers. `argc game release` waits for the entire matrix and
rejects a changed source checkout before it starts Mini's Steam delivery;
this configuration does not rebuild or repackage anything.
[Canonical delivery flow and SDK/login setup](../../../wiki/_internal/engineering/development.md#release).

For macOS, upload the entire signed, notarized and independently stapled `.app`
bundle. Launch the bundle, preserving its layout and signatures. For Windows, upload the complete unpacked tree. The web NSIS installer and DMG
are separate distribution containers and are not these depot payloads. Do not
upload local saves, test profiles, developer credentials or `steam_appid.txt`.

Before actual upload:

- Freeze the release commit, application version, payload hashes, permissions and
  relevant signature/notarization receipts from the producing build.
- Check the Windows prerequisite DLLs before declaring common redistributables
  unnecessary. The native payloads and their actual installation remain QA work.
- Release requires both Mini launch targets, then runs Preview against the
  exact prepared roots. No payload files means no valid upload, regardless of IDs.
- Release uploads with the exact version/SHA description and SetLive test, or
  SetLive empty for explicit `--live` delivery followed by API activation. A
  failed command or missing fresh success receipt fails the release. Steam's
  Build ID and depot manifest IDs remain in the output logs.
- Select test in the Steam client, then install through Steam and verify
  launch, game content, saves/reload and overlay on the supported platforms.
  Actual play supplies the five-minute checklist item; configuration cannot.

After QA and owner approval, an existing test BuildID can still be assigned to
`default` without rebuilding. A new `release --live` instead performs the normal
fresh packaging/upload and activates its new BuildID; pending mobile confirmation
is not success. This release command does not upload full Serakki or change Store
publication, Coming Soon, Valve review or the game's release state.

## First 0.6.0 upload

Publisher API setup was verified on 2026-10-24: dedicated **Mini Release** group
**587761** contains only app **5475010**, with **General** key permission and no
other API permission. The ignored local `.steam/publisher.local` has owner-only
`0600` permissions. A native read through the release helper verified
`response.result = 1` and `response.betas.public.BuildID = 26187150`; test still
used that same BuildID. API activation itself has not been performed; its success,
refusal and pending-confirmation paths have deterministic fixture proof.

Source **42007c8bbb8ec38469c9f61c35e00f652ca12135** was uploaded successfully as
Steam Build **26187150** after full frozen-tree identity checks and a successful
SteamPipe Preview. Its depot manifests are **5475011 → 1535033788322955370**,
**5475012 → 5477146417451068986**, and **5475013 → 7068534082091864282**.
That first upload used a separate input with Preview disabled and SetLive empty,
before automatic test-branch delivery was integrated into release. Receipt and frozen inputs:
`.out/steam-mini/upload-060/`.

The owner explicitly approved the first-build `default` bootstrap required by
Steamworks. Build **26187150** is now active on both **default** and **test**, with
exact reload verification. The test branch description is **Internal Mini 0.6.0
testing**, without a separate branch password; pre-release application ownership
controls access. Actual Steam-installed 0.6.0 gameplay remains separate QA work.
No Store publication, review submission, Coming Soon or game release occurred.

References: [Valve SteamPipe upload](https://partner.steamgames.com/doc/sdk/uploading),
[OS-specific depots](https://partner.steamgames.com/doc/store/application/depots#Operating_System_Depots),
[common redistributables](https://partner.steamgames.com/doc/features/common_redist).
