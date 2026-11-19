import { RegistryContext } from "@effect/atom-react";
import { StartClient } from "@tanstack/react-start/client";
import { getRouterInstance } from "@tanstack/react-start";
import { Effect } from "effect";
import { hydrateRoot } from "react-dom/client";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";

/** Start owns hydration and its one router. Document discard unmounts before producers and host retire. */
void Effect.runPromise(
	mountBrowserDocumentFx(
		Effect.gen(function* () {
			document.documentElement.dataset.host =
				window.serakkiStudio === undefined ? "browser" : "desktop";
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
).catch((cause) => console.error("Serakki document failed.", cause));
