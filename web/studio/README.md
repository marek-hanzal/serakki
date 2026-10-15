# Serakki Studio

Studio is a TanStack Start SPA with one framework document, React root and router.
Its client bootstrap admits the managed-Auth session before dynamically importing
any Editor runtime. The server/prerender path imports only the inert document
shell. Start emits `_shell.html`; the frontend's storage fallback serves that shell
for missing application URLs while actual assets retain their normal 404 behavior.

`src/client.tsx` runs `mountStudioDocumentFx` inside `mountBrowserDocumentFx`.
That one document Scope owns auth, the HTTP Editor host, canonical route execution
and the last-acquired Start React root. Disposal unmounts React before retiring
route execution, settling the pending render acknowledgement, joining accepted
route work and releasing the Board, then disposes the host and registry. Persisted
bfcache transitions retain these owners; discarded startup cannot acquire a late
Editor import. `router.tsx` exposes that exact selected router to Start and creates
only the lightweight shell router during prerender.

`createStudioRouterFx` attaches the canonical `createEditorBranchFx`, which owns
fresh `createEditorRoutesFx` nodes and the required host navigation provider. There is no second RouterProvider, embedded
React root, hash history or duplicate Editor route tree. Canonical route IDs and
literal `getRouteApi` consumers remain identical to the desktop Editor.

Normal URLs such as `/editor/<projectId>/editor/items/list/` preserve the selected
workspace across direct entry and reload. TanStack Router owns recognition,
parameter decoding, search validation and navigation. The shared
`encodeRouteIdFn`/`decodeRouteIdFn` contract preserves exact reserved, dotted and
lone-surrogate identities. Root entry selects the first valid catalog project
and replaces the entry URL with its typed canonical project route. Opening a URL never creates a project. Both
canonical guarded Editor exit actions return to `VITE_SERAKKI_MY_URL`.

The selected host uses the HTTP Project Repository, explicit Refresh, versioned
Resource URLs, browser clipboard and monotonic Tick clock. Board, drafts,
revision conflicts, unsaved navigation and authoring tools retain their canonical
owners. `createEditorRouteSessionFx` owns the shared routed lifecycle. There is no
demo seed or second authoring store. Build, file import/replacement, native
directory actions, MCP and optimization have no Studio capabilities; their
controls follow canonical capability availability.

`VITE_SERAKKI_API_URL` selects the API base ending in `/api`. Hosted finite client
acknowledgements permit My, Studio and Game to run concurrently. Studio opens no
event stream or polling loop. Credentialed finite data requests revalidate the
admitted session. Login retains the complete browser-history deep URL. Session
redirects retain canonical draft/unsaved-navigation ownership until document
retirement. Media delivery remains public; tenancy and license/role authorization
have separate owners.

The target owns Start routing/document composition, host startup and status style
under `@routes`, `studio-entry/ui`, `studio-entry/fx` and `studio-entry/style`.
The Vite configuration composes `HostedBrowserViteConfig` with Start SPA mode;
`[_]shell.tsx` is the inert build-time shell mask, not an Editor route.
`argc web-target-build <dev|prod|local> studio` owns environment selection and
publishes only Start's client output under `.out/web/<environment>/studio`.
No deployment runs from this target.

See [`../README.md`](../README.md) for dependency direction and release commands.
