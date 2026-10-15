# Serakki Studio

Studio mounts the canonical `mountEditorFx` routes and `EditorLayer` from root
`src/`. Its document selects the HTTP Project Repository, explicit Refresh,
versioned Resource URLs, browser clipboard and monotonic Tick clock. Board,
drafts, revision conflicts, unsaved navigation and authoring tools retain their
canonical owners; no demo seed or second authoring store exists here.

The target's `src/studio-entry/` owns document startup, host composition and
the startup status styling under `ui/`, `fx/` and `style/` respectively.
The shared `mountBrowserDocumentFx` retains its mount Scope through bfcache,
closes on document discard and completes failure cleanup before the entry's
own error presentation.
The Vite configuration composes the shared `HostedBrowserViteConfig`.

My links to `/?projectId=<route identity>`. The shared `encodeRouteIdFn`/`decodeRouteIdFn`
contract keeps ordinary IDs raw and preserves reserved IDs and lone surrogates
through browser query encoding. On first entry, Studio translates that ID
to `/#/editor/<encoded ID>/editor/items/list` using the shared route-identity
encoding. Existing hash deep links take precedence over query input; workspace
and project navigation survive reload. Without either input, Studio opens the
first valid catalog project, or offers a return to My if no project exists.
Opening a URL never creates a project. Both guarded Editor exit actions return
to `VITE_SERAKKI_MY_URL`.

`VITE_SERAKKI_API_URL` selects the API base ending in `/api`. The deployed dev
composition uses independent finite client acknowledgements, allowing My, Studio
and Game to run concurrently. Studio opens no event stream or polling loop.
Project, Item, config, Templates, Notes and resource metadata/deletion use the
shared HTTP operations. Resource URLs resolve through the backend's versioned
media endpoint; the browser loads the selected CDN/object URL.

Build, file import/replacement, native directory actions, MCP and optimization
have no Studio host capabilities. Their controls follow canonical capability
availability. A current API session admits the document before downloading and
acquiring the Editor runtime. The deferred import shares document startup's failure
and discard ownership, and credentialed data requests revalidate that session. Login
retains query/hash deep links. Existing draft/unsaved navigation ownership remains
canonical; a session redirect does not preemptively dispose an admitted draft.
Media delivery remains public until renewable resource grants are introduced.
Tenancy and license/role authorization remain separate work.

`vite.config.ts` builds this static document with the shared repository
dependencies; `tsconfig.json` checks this target and its canonical imports.
The root `argc web-target-build <dev|prod|local> studio` command owns build
environment and output selection. No deployment runs from this target.

See [`../README.md`](../README.md) for dependency direction and release commands.
