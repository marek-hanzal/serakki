# Steam integration

Optional storefront identity, overlay, storage root and Auto-Cloud for Game. Studio and website demos have no Steam provider. Setup and launch steps: [development.md](../engineering/development.md#steam-identity-and-overlay).

## Owners

| Owner | Responsibility |
| --- | --- |
| [`@steam`](../../@steam/README.md) ([`steam.cpp`](../../@steam/src/steam.cpp), [`overlay.m`](../../@steam/src/overlay.m)) | Node-API addon: SDK pointers, copied values, macOS Metal overlay surface. No engine dependency. |
| [`createSteamPlatformFx`](../../@game/main/createSteamPlatformFx.ts) | SDK library, initialization, callback fiber and shutdown inside the Electron process Scope; its JSDoc owns SDK lifetime rules. |
| [`attachSteamOverlaySurfaceFx`](../../@game/main/attachSteamOverlaySurfaceFx.ts) | Scoped overlay surface lifetime in the existing BrowserWindow. |
| [`PlatformIdentity`](../../@game/src/platform-identity/service/PlatformIdentity.ts) | Main-process identity read for account-scoped data: `ready`, `absent`, `unavailable` or `PlatformIdentityError`. |
| [`.steam/auto-cloud.json`](../../.steam/auto-cloud.json) | Checked-in Auto-Cloud target configuration. |

## Activation and identity

- Steam loads only with `--steam`; application mode selects Mini App ID **5475010** or Game App ID **5475020**.
- Never ship or hardcode a developer's Steam-client library path.
- Identity is read from the SDK on demand, never persisted or cached, and grants no account access, entitlement, DRM or achievements; offline Steam may still report a local identity.
- A replacement provider implements the same capabilities in host composition, without engine/provider conditionals.

## Overlay

- Shift+Tab stays Steam-owned; Game issues no overlay commands and reads no overlay availability.
- Only `GameOverlayActivated_t` reports activation. It sends the existing host pause event; the Game Menu pauses the Game Loop and stays open after the overlay closes.
- macOS uses one child surface in the existing window ([`attachSteamOverlaySurfaceFx`](../../@game/main/attachSteamOverlaySurfaceFx.ts)) and launch configuration must target the `.app`; Windows selects the in-process GPU hook before app readiness.

## Storage root

- Without `--data`, both editions use `.serakki-steam-<SteamID>` below the user home (macOS/Linux) or roaming AppData (Windows).
- Mini and full Serakki share that tree, including settings and diagnostics; Studio stays separate.
- Saves stay keyed by `packageId`, so `serakki-mini` slots continue across editions.
- An unavailable Steam account refuses automatic storage selection; use `--data` or launch without `--steam`.
- Previous roots are neither read nor migrated. A second instance may focus an existing window only when provider mode and resolved root match.

## Auto-Cloud

- Mini **5475010** owns `game/saves/serakki-mini/*.serasave`; full Serakki **5475020** owns `game/saves/serakki/*.serasave`, below the SteamID root.
- Each package's files have exactly one Cloud namespace; custom Serapacks are not yet included.
- Settings, Studio projects, other packages, runtime metadata, diagnostics and pending/lock files stay local.
- Custom `--data` roots are not registered with Steam. Rules use WinAppDataRoaming with MacHome/LinuxHome overrides; dynamic in-session sync is disabled.
- Steam owns launch/exit sync and conflict resolution; there is no Cloud API writer or local mirror. Each slot is independently atomic; the collection is not a transaction.
- Both App IDs expose Cloud to all entitled accounts (`developerOnly: false`); keep provider settings and the checked-in configuration aligned.
- Cloud is verified only when the exact published BuildID writes the SteamID root (no legacy roots added to pass) and two real clients prove upload/download, slot timestamps, deletion/reset, offline conflicts and account isolation.

## Packaging

Game's `electron-*` tasks stage the addon beside the SDK library ([development.md](../engineering/development.md#steam-identity-and-overlay)); signed macOS releases need Valve's overlay entitlements ([release preparation](../engineering/development.md#release-preparation)). Windows/Proton execution and the live overlay need their own check.
