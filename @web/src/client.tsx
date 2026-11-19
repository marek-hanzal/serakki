import { RegistryContext } from "@effect/atom-react";
import { getRouterInstance } from "@tanstack/react-start";
import { StartClient } from "@tanstack/react-start/client";
import { Effect } from "effect";
import { hydrateRoot } from "react-dom/client";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";

/** Start owns Web hydration; document discard unmounts before its demo producers and host retire. */
void Effect.runPromise(
	mountBrowserDocumentFx(
		Effect.gen(function* () {
			document.documentElement.dataset.host = "browser";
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
