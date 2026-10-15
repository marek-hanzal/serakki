# Hosted targets

`web/` owns deployable composition roots. Shared engine, authoring, compiler,
schemas, UI, and HTTP contracts remain in the repository's root `src/`.
Targets import those exact owners directly; root application/native code and
tooling never import anything from `web/`, including resources and erased types.
[Dependency Cruiser](../.dependency-cruiser.cjs) enforces this direction.

| Target | Responsibility | Current state |
| --- | --- | --- |
| [`site`](site/README.md) | Public documents and temporary interactive examples | Existing website; published locally to Bunny with all hosted targets |
| [`my`](my/README.md) | Main menu, game/project selection and target navigation | Shared launcher/selector UI; finite catalog and project creation |
| [`studio`](studio/README.md) | One authoring project and its test Board | Canonical Editor with persisted projects, Items, config, Notes and Board |
| [`game`](game/README.md) | One published game and its save/session | Canonical installed Game, Pixi, audio, introduction, menu and save slots |
| [`api`](api/README.md) | Neon Hono/Effect backend | PostgreSQL projects, saves and preferences; private S3 resource locations |

These are deployment boundaries, not copies of domain implementations or
independent package dependency trees. The repository keeps one package manifest,
lockfile, toolchain, and canonical engine. Web-specific entrypoints, routing,
layout, build configuration, and host composition belong to the target that uses
them. The public site's responsive layout stays confined to `site/`.

`my` can navigate to Studio/Game, and direct target URLs must also work. Merely
opening the launcher must not acquire or retire either running product's session.
Studio and Game may run concurrently. Hosted client open/close requests are
nonexclusive acknowledgements. The current composition shares persisted data:
no authentication, accounts or user isolation. PostgreSQL transactions own
project revisions, Note timestamps and per-package save writes through typed
Kysely queries. Versioned SQL migrations run during Terraform deployment before
the Function; HTTP requests never initialize or migrate tables. Browser documents
own their separate live engines/drafts; the desktop backend's process-wide
singleton is not used by this API.

My links carry `encodeRouteIdFn` identities through URLSearchParams. Game accepts
`/?packageId=...` and the one-shot `newGame=true` intent; Studio accepts
`/?projectId=...` and then uses canonical Editor paths in hash history. Direct
entry and reload require no CDN SPA fallback. Leaving either product settles
its existing save/draft navigation boundary before returning to My.

Studio seeds are editable copies of the built Serakki/Mini Game directories,
not the complete authoring source libraries: source Notes, unused Music and
original oversized Artwork are not included. Seeds are inserted once; deployments
do not overwrite edits or resurrect deleted seeds. Game publication changes only
through local source build/deploy. Cloud Build, file import/replace, MCP, Optimize
and native directory capabilities are absent in this first hosted composition.

## Build and deployment

`argc web-build dev|prod` builds/typechecks all four frontends, prepares canonical
Serakki/Mini publication metadata and media, bundles the Hono API and standalone
SQL migration program, and validates the
dependency graph. Outputs live in `.out/web/<environment>/<target>`. No provider
credentials enter build tools. `site` retains the existing `website-*` commands.
[`prepareHostedPublicationFx`](../src/hosted-publication/fx/prepareHostedPublicationFx.ts)
stages immutable media by content hash, deduplicated across both games. Only
metadata/config enters the API bundle; media bytes go directly through Bunny.
API-generated placeholder resources use private S3 and signed delivery URLs.

`argc deploy dev|prod` is the common release entrypoint. It builds every target
before changing cloud resources, applies the environment's Terraform (including
the API deployment), uploads non-HTML files in batches of four across all static
targets before HTML. The new Function starts with a pending publication;
API catalog reads retain the PostgreSQL active publication. Only after all assets
succeed does the publisher upload the immutable readiness receipt, activate that
candidate through the API, publish HTML and purge the Bunny pull-zone caches.
Each failed batch is drained before publication stops; HTML and cache purge never
follow a failed asset upload. Old files remain available to open tabs. This is a coordinated command, not an
atomic transaction across CDN hosts; HTML publication or purge failure can leave
a partial release.

The pinned fork in `../terraform-provider-neon` owns Function deployments, managed
Better Auth and custom-domain registration. Terraform feeds its returned CNAME
directly into Bunny DNS. `infra/provider.json` pins the exact source commit,
version and binary digests; a project-local mirror supplies the verified provider
binaries. No Neon CLI or API-DNS fallback is used.
`argc web-smoke dev|prod` verifies public HTTPS after publication and DNS/TLS
provisioning. Build outputs include a deterministic `api.zip` with `index.mjs`
at its root, which must exist before infrastructure plan/apply.

[`../infra/README.md`](../infra/README.md) owns secrets, Terraform, DNS activation
and the existing website cutover. [`../DEVELOPMENT.md`](../DEVELOPMENT.md) maps
repository commands. Authentication and user isolation remain future work;
the current composition shares its persisted data among visitors.
