import { RegistryContext } from "@effect/atom-react";
import { getRouterInstance } from "@tanstack/react-start";
import { StartClient } from "@tanstack/react-start/client";
import { Effect } from "effect";
import { hydrateRoot } from "react-dom/client";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";

/**
 * Each Start application's client entry: Start owns hydration and its one router.
 * Document discard unmounts before the router's document producers and host retire.
 */
export const hydrateStartDocumentFx = Effect.fn("hydrateStartDocumentFx")(() =>
	mountBrowserDocumentFx(
		Effect.gen(function* () {
			yield* Effect.addFinalizer(() =>
				Effect.gen(function* () {
					const router = yield* Effect.promise(async () => getRouterInstance());
					yield* router.options.context.documentRetirementFx;
				}),
			);
			yield* Effect.acquireRelease(
				Effect.sync(() =>
					hydrateRoot(
						document,
						<RegistryContext.Provider value={RendererAtomRegistry}>
							<StartClient />
						</RegistryContext.Provider>,
					),
				),
				(root) => Effect.sync(() => root.unmount()),
			);
		}),
	),
);
