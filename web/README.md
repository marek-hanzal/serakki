# Hosted targets

`web/` owns deployable composition roots. Shared engine, authoring, compiler,
schemas, UI, and HTTP contracts remain in the repository's root `src/`.
Targets import those exact owners directly; root application/native code and
tooling never import anything from `web/`, including resources and erased types.
[Dependency Cruiser](../.dependency-cruiser.cjs) enforces this direction.

| Target | Responsibility | Current state |
| --- | --- | --- |
| [`site`](site/README.md) | Public documents and temporary interactive examples | Existing website, moved intact; builds and publishes through the current website commands/workflow |
| [`my`](my/README.md) | Main menu, game/project selection and target navigation | Static hello page |
| [`studio`](studio/README.md) | One authoring project and its test Board | Static hello page |
| [`game`](game/README.md) | One published game and its save/session | Static hello page |
| [`api`](api/README.md) | Neon Hono/Effect backend and account/workspace persistence | Bundled Hono hello handler for Node.js 24 |

These are deployment boundaries, not copies of domain implementations or
independent package dependency trees. The repository keeps one package manifest,
lockfile, toolchain, and canonical engine. Web-specific entrypoints, routing,
layout, build configuration, and host composition belong to the target that uses
them. The public site's responsive layout stays confined to `site/`.

`my` can navigate to Studio/Game, and direct target URLs must also work. Merely
opening the launcher must not acquire or retire either running product's session.
Studio and Game may run concurrently. Cloud API authority must be scoped to the
authenticated user/workspace and concrete project/save; the desktop backend's
process-wide singleton is not a hosted session or tenant model.

## Build and deployment

`argc web-build dev|prod` builds/typechecks the public site, stages the three
static hello pages, bundles the Hono API with its dependencies, and validates the
dependency graph. Outputs live in `.out/web/<environment>/<target>`. No provider
credentials enter build tools. `site` retains the existing `website-*` commands.
The hello pages intentionally have no framework or runtime dependencies.

`argc deploy dev|prod` is the common release entrypoint. It builds every target
before changing cloud resources, applies the environment's Terraform (including
the API deployment once its provider is integrated), uploads non-HTML files across
all four static targets before HTML, and purges their Bunny pull-zone caches.
Old files remain available to open tabs. This is a coordinated command, not an
atomic transaction across CDN hosts; HTML publication or purge failure can leave
a partial release.

The extended Neon provider is being implemented in the separate
`../terraform-provider-neon` repository. Deployment currently stops before any
cloud operation until `infra/app/functions.tf` integrates its Function, custom
domain and Auth resources. There is no imperative Neon CLI or API-DNS fallback.
The Hono bundle is ready; a running Neon backend is still pending that integration
and real credentials. `argc web-smoke dev|prod` verifies public HTTPS responses
for all five targets after publication and domain provisioning.

[`../infra/README.md`](../infra/README.md) owns secrets, Terraform, DNS activation
and the existing website cutover. [`../DEVELOPMENT.md`](../DEVELOPMENT.md) maps
repository commands. Deep links, hosted authentication/session composition and
private object access are future product work; the hello targets implement none.
