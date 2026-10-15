import { RegistryContext } from "@effect/atom-react";
import { StartClient } from "@tanstack/react-start/client";
import { Effect } from "effect";
import { hydrateRoot } from "react-dom/client";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { WebsiteRendererLayer } from "../website-runtime/layer/WebsiteRendererLayer";

void Effect.runPromise(
	mountBrowserDocumentFx(
		Effect.gen(function* () {
			yield* Effect.acquireRelease(RendererRuntime.installFx(WebsiteRendererLayer), () =>
				RendererRuntime.disposeEffect.pipe(
					Effect.ensuring(Effect.sync(() => RendererAtomRegistry.dispose())),
				),
			);
			yield* RendererRuntime.contextEffect;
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
).catch((cause) => console.error("Board renderer failed to start.", cause));
