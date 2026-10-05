import { RegistryContext } from "@effect/atom-react";
import { StartClient } from "@tanstack/react-start/client";
import { Effect } from "effect";
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { WebsiteRendererLayer } from "./website-runtime/layer/WebsiteRendererLayer";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

// This public document owns the renderer host; the Editor iframe owns a separate host.
Effect.runSync(RendererRuntime.installFx(WebsiteRendererLayer));
void RendererRuntime.runPromise(RendererRuntime.contextEffect)
	.then(() => {
		startTransition(() => {
			const root = hydrateRoot(
				document,
				<StrictMode>
					<RegistryContext.Provider value={RendererAtomRegistry}>
						<StartClient />
					</RegistryContext.Provider>
				</StrictMode>,
			);
			window.addEventListener("pagehide", (event) => {
				if (event.persisted) return;
				root.unmount();
				void RendererRuntime.dispose().finally(() => RendererAtomRegistry.dispose());
			});
		});
	})
	.catch((cause) => console.error("Website renderer failed to start.", cause));
