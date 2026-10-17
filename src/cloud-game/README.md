# Cloud installed Game

The root Start tree mounts these owners under `/my/game/$packageId` after cloud
account admission. Board, Settings and Cheats use `/board`, `/settings` and
`/cheats`; TanStack owns recognition, exact decoded package identity, search and
navigation. [`GameSearchSchema`](schema/GameSearchSchema.ts) owns the one-shot
`newGame` intent. Consuming it replaces typed search without retiring the package
session.

[`hostedDefaultGameQueryOptions`](query/hostedDefaultGameQueryOptions.ts)
owns the document-scoped default lookup's 60-second freshness; its admitted view
uses Suspense and typed replacement navigation. Ordinary explicit package entry
acquires its installed resource directly. The `newGame` path retains a fresh
metadata/save check before offering destructive confirmation; that admission and
the live installed resource never become query-cache state.

[`useCloudGameNavigation`](ui/useCloudGameNavigation.ts) supplies typed return
navigation to `/my/dashboard` directly to the two cloud entry views.
[`useHostedGameController`](ui/useHostedGameController.ts) binds each keyed
package view's waiter and continuation to its exact AbortSignal. Accepted reset,
restore, recovery and release operations retain canonical Installed Game
settlement. Late results cannot navigate or publish into a successor package.
[`createCloudGameSessionFx`](fx/createCloudGameSessionFx.ts) joins that route's
producers, then closes its exact last adopted resource on departure. Returning
to the same package waits for the accepted save and acquires a fresh resource.

[`HostedGameApp`](ui/HostedGameApp.tsx) composes canonical Installed Game,
introduction, resources, Game Menu and Pixi Board. Its child routes retain the
same installed resource. Board departure pauses that exact Game; only the
returned Board with a closed menu resumes it. Settings retains command ownership
until navigation settles. Cheats rechecks availability after admission and
settles commands before revocation returns to Board.

The physical Start document selects
[`CloudRendererLayer`](../cloud-runtime/layer/CloudRendererLayer.ts) once.
Game and Editor borrow child sessions of that common host; these UI owners never
install or replace it. Pack media retains its publication/resource authority and
does not become a shared application CDN asset. Browser termination remains best
effort; explicit save and accepted release own durable persistence.
