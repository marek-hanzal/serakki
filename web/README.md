# Hosted targets

`web/` owns deployable composition roots. Shared engine, authoring, compiler,
schemas, UI, and HTTP contracts remain in the repository's root `src/`.
Targets import those exact owners directly; root application/native code and
tooling never import anything from `web/`, including resources and erased types.
Tests under `test/` may exercise their hosted target directly.
[Dependency Cruiser](../.dependency-cruiser.cjs) enforces this direction.

| Target | Responsibility | Current state |
| --- | --- | --- |
| [`site`](site/README.md) | Public documents and temporary interactive examples | Existing website; published locally to Bunny with all hosted targets |
| [`my`](my/README.md) | Public account entry pages, player dashboard and target navigation | Public registration/login; verified Profile, prepared library and live storage catalog |
| [`studio`](studio/README.md) | One authoring project and its test Board | Canonical Editor with persisted projects, Items, config, Notes and Board |
| [`game`](game/README.md) | One published game and its save/session | Canonical installed Game, Pixi, audio, introduction, menu and save slots |
| [`api`](api/README.md) | Neon Hono/Effect backend | PostgreSQL projects, saves and preferences; private S3 resource locations |

These are deployment boundaries, not copies of domain implementations or
independent package dependency trees. The repository keeps one package manifest,
lockfile, toolchain, and canonical engine. Web-specific entrypoints, routing,
layout, build configuration, and host composition belong to the target that uses
them. Public landing documents and My's public account routes have
independent mobile/desktop compositions. Game and Studio keep fixed desktop layouts. My admits its fixed desktop
dashboard at 1280px; narrower viewports see a public computer-required notice
without acquiring authentication or the dashboard. `src/serakki-brand` owns the palette and
type shared by the landing and public account pages.

My owns Profile, prepared My Games and a live channel catalog; game and project
launching are deferred until those pages receive account-aware data. Direct
Studio/Game URLs still work. Opening My never acquires or retires either running
product's session.
Studio and Game may run concurrently. Hosted client open/close requests are
nonexclusive acknowledgements. The current composition shares persisted data:
managed Auth gates product acquisition and API data, without user isolation or
license/role authorization. `/login/` and `/register/` remain public; Editor media
delivery and public Pack bytes retain their current anonymous access. PostgreSQL transactions own
project revisions, Note timestamps and per-package save writes through typed
Kysely queries. Versioned SQL migrations run during Terraform deployment before
the Function; HTTP requests never initialize or migrate tables. Browser documents
own their separate live engines/drafts; the desktop backend's process-wide
singleton is not used by this API.

All frontends use TanStack Start. My prerenders its five finite documents;
Game and Studio ship SPA shells; Site prerenders public and isolated demo documents.
Game uses a native `/$packageId/` parent with Board, Settings and Cheats children.
Its root selects the explicit default game; `newGame=true` is a typed one-shot
search intent. Studio uses canonical `/editor/$projectId/...` paths; its root
selects the first valid project. Neither product reads legacy query identity inputs.
The shared exact ID codec belongs to native params parse/stringify, escaping
periods inside reserved JSON segments without changing the decoded identity.
The concrete account route contract and canonical search schemas supply My views
and framework-built cross-origin login/registration destinations.
Bunny serves actual HTML/assets first, then emitted application shells only for
extensionless My/Game/Studio navigation. Site demos stay static physical documents;
the Editor iframe uses memory history. Missing JS/CSS/media remain real 404s.
Leaving either admitted product settles its save/draft boundary before returning to My.

Official authoring projects stay local. Publication distributes only completed
packs and never creates Studio projects. Existing hosted projects and their edits
have an independent lifecycle. Game publication remains the active database
catalog; deploy uploads a new candidate without activating it. Cloud Build, file
import/replace, MCP, Optimize and native directory capabilities are absent.

## Build and deployment

`argc preview-web` builds the current sources in Docker, serves local HTTPS
Site/My/Game/Studio documents and runs the same API bundle against cloud dev.
Portless supplies the `.serakki.localhost:1355` product origins without manual
DNS or port configuration. The API retains cloud dev's active catalog and media;
preview never activates its embedded empty publication candidate. The landing's
fresh source Pack is served under its local `/__packs/` path. Only the API
container receives database/S3 credentials, and migrations finish before its
listener opens. [`../DEVELOPMENT.md`](../DEVELOPMENT.md) owns setup and lifecycle.

`argc web-build dev|prod` builds/typechecks all four frontends, prepares canonical
Serakki/Mini publication metadata and media, bundles the Hono API and standalone
SQL migration program and credential-free publication inputs, and validates the
dependency graph. Outputs live in `.out/web/<environment>/<target>`. No provider
credentials enter build tools. `site` retains the existing `website-*` commands.
[`prepareHostedPublicationFx`](../src/hosted-publication/fx/prepareHostedPublicationFx.ts)
uses the same [`pack producer`](../src/hosted-publication/fx/writeHostedPackFx.ts)
as the landing page. Game and Site ship clients; hosted gameplay media/manifests
live separately in `.out/web/<environment>/<channel>`. Each project has
`<encoded-project-id>/pack.json` and `assets/<body-hash>.avif` or `.ogg`.
The manifest is byte-identical to the native Build. Its existing UID/type/size/hash
inventory owns delivery identity; no extra asset metadata or URLs enter config.
Equal bodies inside a project share one URL, including across configuration changes.
Changed media gets a new hashed URL while its UID stays unchanged.
The API stores active catalog descriptors and pack URLs; reading a game fetches
and validates its exact manifest with the shared
[`reader`](../src/game-pack/fx/readGamePackFx.ts). The landing uses that reader
before its interactive Game/Editor admission; its prerendered copy and images
use the same build-produced metadata. Landing packs are absent from the Game catalog.
The API candidate contains only completed-game descriptors and manifest URLs.
API-generated placeholder resources use private S3 and signed delivery URLs.

`argc deploy dev|prod` is the common release entrypoint. It builds every target
before changing cloud resources, then applies the environment's Terraform,
including API deployment and all static publication. Repository-only
[`web-deployment`](../src/web-deployment/fx/prepareWebDeploymentFx.ts) rehashes the
seven target manifests, validates pack identity and resource bodies, and admits
the exact current readiness receipt. It writes credential-free `deployment.json`
with local source paths, SHA-256 hashes, content types and project cleanup sets;
it performs no remote I/O. `infra-plan` and `infra-apply` repeat this admission
before loading credentials.

The pinned independent S3 Sync provider `0.1.2` owns bulk remote listing, file-set
diff and upload. AWS SDK for Go v2 owns retry/backoff, cancellation and complete
request-body replay, including short-lived `NoSuchBucket` after creating a zone.
Terraform state holds acknowledged hashes and ETags; partial successful uploads
survive failed updates without a local upload cache. Opaque ETags require one
initial upload of unacknowledged existing files, then subsequent applies use diff.

Terraform sequences ordinary assets from all seven targets, the exact current
readiness receipt, three channel catalogs/current pack documents, and finally
four frontend HTML sets. Failed assets block receipt, metadata and HTML; failed
metadata or HTML blocks purge and cleanup. The new Function's embedded publication
remains pending. No API activation request is made, so PostgreSQL retains its
active catalog until the separate activation mechanism is introduced. Its expected
pack hash does not follow a replaced current pack automatically; browser refresh
cannot settle that deferred Game integration.

Native Bunny actions request purges for the four frontend zones and exact mutable
channel `catalog.json`/`pack.json` URLs on every apply, including unchanged files.
URL purges use `async = true`; Terraform waits for request acceptance and CDN
propagation remains eventual. Failed requests block cleanup and the next apply
requests purges again. Acceptance does not establish complete edge visibility.
Hashed media caches remain intact. Terraform defaults distribution CDN/browser
caching to one year, with `immutable` non-JSON responses. JSON manifests, catalogs,
health and receipts override that to five minutes at the CDN and one minute in
browsers.

After accepted purges, a separate filtered prune resource for each published
project deletes retired flat lowercase 64-hex AVIF/Ogg bodies only in that
project's assets directory. Arbitrary and nested files, other projects and old
frontend bundles remain untouched. There is no pack archive, retention window or
cross-project dedupe; an old client may require a refresh. Publication spans
multiple hosts and may leave a partial release after failure.
`argc web-publish-plan dev|prod` aliases the complete infrastructure/publication
Terraform plan for an already prepared build. It performs no apply, upload,
activation or purge; run `argc web-build <environment>` first.

Distribution has three independent Storage/Pull Zones in each environment:

| Channel | Production hostname | Contents and admission |
| --- | --- | --- |
| Public | `public.serakki.dev` | Mini and landing packs, anonymously readable |
| Premium | `premium.serakki.dev` | Serakki, tokens required across the entire zone |
| Community | `community.serakki.dev` | Anonymous distribution, no packs yet |

Dev inserts `.dev` before `.serakki.dev`. Every hostname serves only its own
storage; the generated Bunny hostname has the same token policy. Public and
community origins contain no premium files. Channel roots use the same
current `pack.json` plus content-addressed `assets/` layout, without `/public` or `/protected` path prefixes.
Terraform replaces the previous mixed `pack.*` infrastructure; content is rebuilt
and uploaded, with no migration or compatibility aliases. Premium token issuance,
license checks and claims are the next access-flow change.
Premium is intentionally unavailable to players until that flow exists.
Existing database projects/saves are retained, and uploads do not activate the
candidate catalog or rewrite old active URLs.

The prepared access contract requires a Premium pack's project ID to equal its
license code: `serakki` authorizes only that project's `/serakki/` directory.
The future API issuer must validate the live user assignment and its nullable
`from`/`to`, then sign only the exact canonical project prefix with a trailing
slash (`token_path=/serakki/`), never `/`, a caller-supplied prefix or a partial
match such as `/serakki`. Tokens must expire no later than the assignment's `to`.
`/serakki-mini/` and every other project remain outside that grant. The shared
project stem encoder still owns exact filesystem/URL identity. Bunny's
[directory tokens](https://bunny.net/blog/were-bringing-token-authentication-to-the-next-level/)
carry this scope; Terraform does not evaluate licenses.

[`pack-catalog`](../src/pack-catalog/README.md) discovers games directly from each
channel's live storage folders. Its root `catalog.json` contains only
`{ serakki, channel }`; it never lists games. A game folder's current `pack.json`
is the full canonical GamePack manifest. Only one current pack is stored per
project. The landing producer writes `site/<project>/pack.json` and assets under
that reserved namespace without making a root game entry. Deleting a game's
current manifest removes it from discovery.

My reads `GET /api/catalog?url=<CDN-root>` through its authenticated request
capability. The API accepts only configured CDN roots, lists their actual folders
with the native S3 SDK and reads current manifests with private read-only keys.
It derives card metadata, current pack URLs and exact content hashes from those bytes. The result
preserves source and channel independently of player admission; no SQL write or
catalog activation runs. The existing Game load path still uses its previously
activated database publication until the separate access-flow change.

Premium exposes only its channel sidecar and public `catalog/*.avif` covers without
tokens. Covers use the project's icon or splash image; actual project media and
manifests remain protected. `catalog/` is a reserved public namespace and cannot
be a game project ID. My renders **Premium / Free / Community** tabs using the
Editor section bar and cards. Grants, claims and playable admission remain separate.

The [released Neon provider fork](https://github.com/marek-hanzal/terraform-provider-neon/releases) owns Function deployments, managed
Better Auth and custom-domain registration. Terraform feeds its returned CNAME
directly into Bunny DNS. [`infra/provider/neon.json`](../infra/provider/neon.json) pins the exact source commit,
version and binary digests; a project-local mirror supplies the verified provider
binaries. No Neon CLI or API-DNS fallback is used.
`argc web-smoke dev|prod` verifies public HTTPS after publication and DNS/TLS
provisioning. Build outputs include a deterministic `api.zip` with `index.mjs`
at its root, which must exist before infrastructure plan/apply.

[`../infra/README.md`](../infra/README.md) owns secrets, Terraform, DNS activation
and the existing website cutover. [`../DEVELOPMENT.md`](../DEVELOPMENT.md) maps
repository commands. Authenticated users currently share persisted data;
user isolation and license/role enforcement remain separate work.
