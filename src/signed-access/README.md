# Signed access

[createSignedAccessFx](fx/createSignedAccessFx.ts) owns the lifecycle of expiring
transport grants. New signed integrations use this owner rather than adding
expiry checks to callers. It retains grants only; every file transfer and media
load still consumes the authoritative remote body.

The domain supplies an exact reuse key, batched acquisition and its active
account/consumer admission. A missing key means one operation, without reuse.
The owner checks the server's Unix-second expiry at transfer admission with a
120-second margin covering the existing ninety-second read retry budget.
Concurrent acquisitions join a single gate; that gate never covers consumption.
A native Effect cache retains successful grants with server-deadline TTL and capacity 256. Cache operations use the owner clock even when DOM/Pixi consume the capability from another fiber. Failed or interrupted acquisition is not retained. Seeding cannot replace a later lease.

Reads may keep consumption open through a later expiry failure. They retry only
after obtaining a later lease; rejection of an unchanged lease stops. An old
failure cannot invalidate a successor obtained by another consumer. Mutations
never receive automatic replay. No timer polls or renews idle access.

Current users:

- [Remote file access](../remote-filesystem/fx/createRemoteFileAccessFx.ts) owns
  exact S3 request identity and the known Game save and shared preference prefetch cohort.
  Shared Studio Export also consumes this owner through direct S3 download capabilities;
  each captures its admitted inventory ETag, requires it for transfer, and sends
  `If-Match` while incrementally streaming the body to the selected local file.
  Display media retains its separate CDN capability. Renewal changes transport
  access only, never the selected project, media version or ETag.
  Reading an exact current save warms all five slot PUT grants and its package
  inventory in the same batch; write-first entry retains that existing warm-up.
  The first shared preference read warms its exact JSON PUT alongside the GET.
  Studio media uploads warm their exact project's JSON write grant in the same
  signing batch; transfers still write media before publishing the JSON.
  [Remote filesystem](../remote-filesystem/fx/createRemoteFileSystemFx.ts) checks
  through this capability immediately before each actual transfer, including
  transfers delayed behind another batch's acquisition or cooldown.
- [Studio media access](../user-data/fx/createUserDataMediaAccessFx.ts) shares one
  account Studio-directory CDN grant across stored Studio media for the active document.
  Exact account/path/version media keys remain independent of renewed URLs;
  imported blob previews and desktop filesystem URLs keep their existing lifecycle.
- [Game media access](../game-catalog/fx/createGameMediaAccessFx.ts) shares project grants across catalog icons and loaded Games for one account document.
  [Game media URLs](../game-catalog/fx/createGameMediaUrlsFx.ts) keep the accepted
  immutable media identity separate from a renewable project-directory grant.
  [MediaImage](../resource-delivery/ui/MediaImage.tsx),
  [TextureStore](../tile-rendering/fx/createTextureStoreFx.ts) and
  [native media sources](../resource-delivery/fx/createMediaElementSourcesFx.ts)
  consume that read capability. UI and gameplay never check expiry or ask the
  player to renew it.

Changing this owner affects direct cloud Game reads/writes and protected media
admission. It does not change portable pack/save bytes, Game Runtime, Studio
write policy, Auth session duration or provider signing policy.
