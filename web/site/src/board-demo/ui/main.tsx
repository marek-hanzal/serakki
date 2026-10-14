import { RegistryContext } from "@effect/atom-react";
import { CatchBoundary } from "@tanstack/react-router";
import { Effect } from "effect";
import { createRoot } from "react-dom/client";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { WebsiteRendererLayer } from "../../website-runtime/layer/WebsiteRendererLayer";
import { websiteBoardSlots } from "../../playground/fn/readWebsiteTemplateFn";
import { NativeBoard } from "./NativeBoard";
import "../style/board-demo.css";

const element = document.getElementById("root");
if (element === null) throw new Error("The Board document has no mount element.");
const requested = new URLSearchParams(window.location.search).get("board");
const demo = websiteBoardSlots.find((slot) => slot === requested);
if (demo === undefined) throw new Error("The Board document requires a named website Board.");

Effect.runSync(RendererRuntime.installFx(WebsiteRendererLayer));
void RendererRuntime.runPromise(RendererRuntime.contextEffect)
	.then(() => {
		const root = createRoot(element);
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<CatchBoundary
					getResetKey={() => demo}
					errorComponent={() => (
						<div className="grid size-full place-items-center">
							This world hit a snag. Reload the page to try again.
						</div>
					)}
					onCatch={(cause) => console.error("Demo Board failed.", cause)}
				>
					<NativeBoard demo={demo} />
				</CatchBoundary>
			</RegistryContext.Provider>,
		);
		window.addEventListener("pagehide", (event) => {
			if (event.persisted) return;
			root.unmount();
			void RendererRuntime.dispose().finally(() => RendererAtomRegistry.dispose());
		});
	})
	.catch((cause) => {
		console.error("Board renderer failed to start.", cause);
		element.textContent = "This world couldn’t open. Reload to try again.";
	});

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
