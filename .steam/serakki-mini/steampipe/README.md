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

| Depot | Platform | Steam staging root | Steam executable | Arguments |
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

The [AppBuild input](app_build_5475010.vdf) maps each staging directory's contents
to that depot's installation root. Its paths are relative to this input file,
and it selects **SetLive test**. This is retained upload configuration, not an
automated delivery command. No current mise task prepares those staging roots,
uploads payloads or activates branches. Logs/cache and sanitized delivery receipts
belong under `@game/.out/steam/steampipe/mini/`.

## Release handoff

Game's [module tasks](../../../@game/mise.toml) build and package the selected Mini
projects. Prepared application trees live under `@game/.out/desktop/release/`;
Steam staging and delivery remain separate. The AppBuild input never compiles or
repackages them. [Release preparation](../../../wiki/_internal/engineering/development.md#release-preparation)
owns the remaining delivery work and evidence limits.

For macOS, upload the entire signed, notarized and independently stapled `.app`
bundle. Launch the bundle, preserving its layout and signatures. For Windows, upload the complete unpacked tree. The web NSIS installer and DMG
are separate distribution containers and are not these depot payloads. Do not
upload local saves, test profiles, developer credentials or `steam_appid.txt`.

Before actual upload:

- Freeze the release commit, application version, payload hashes, permissions and
  relevant signature/notarization receipts from the producing build.
- Check the Windows prerequisite DLLs before declaring common redistributables
  unnecessary. The native payloads and their actual installation remain QA work.
- Prepare both Mini staging roots from matching platform builds, then run
  SteamPipe Preview against those exact bytes before upload.
- Record the exact version/source SHA, BuildID and depot manifest IDs from
  the actual upload. Branch activation/readback is a separate delivery step;
  a missing success receipt never proves completion.
- Select test in the Steam client, then install through Steam and verify
  launch, game content, saves/reload and overlay on the supported platforms.
  Actual play supplies the five-minute checklist item; configuration cannot.

After QA and owner approval, an existing test BuildID can be assigned to `default`
without rebuilding. Verify the exact activated BuildID; pending mobile confirmation
is not completion. Build delivery and branch activation do not publish Store
content, enable Coming Soon, submit a Valve review or release the game.

## First 0.6.0 upload

Publisher API setup was verified on 2026-10-24: dedicated **Mini Release** group
**587761** contains only app **5475010**, with **General** key permission and no
other API permission. The ignored local `.steam/publisher.local` has owner-only
`0600` permissions. A read at that checkpoint verified
`response.result = 1` and `response.betas.public.BuildID = 26187150`; test still
used that same BuildID. API activation itself was not performed by that verification.

Source **42007c8bbb8ec38469c9f61c35e00f652ca12135** was uploaded successfully as
Steam Build **26187150** after full frozen-tree identity checks and a successful
SteamPipe Preview. Its depot manifests are **5475011 → 1535033788322955370**,
**5475012 → 5477146417451068986**, and **5475013 → 7068534082091864282**.
That first upload used a separate input with Preview disabled and SetLive empty.
Receipt and frozen inputs:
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
