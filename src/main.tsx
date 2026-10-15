import { Effect, Scope } from "effect";
import { createRoot } from "react-dom/client";
import { SessionReplacedView } from "~/application-shell/ui/SessionReplacedView";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { BrowserRendererLayer } from "~/application-runtime/layer/BrowserRendererLayer";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { bootstrapRendererFx } from "~/renderer-bootstrap/ui/bootstrapRendererFx";
import { createSerakkiRouterFx } from "~/createSerakkiRouterFx";
import "~/launcher/ui/launcher.css";
import "~/main.css";

// Matching the terminal document must precede host admission; no route loaders run here.
const router = Effect.runSync(
	createSerakkiRouterFx({
		rendererRuntime: RendererRuntime,
	}),
);
const [, routeParams, matchedRoute] = router.getMatchedRoutes(router.state.location.pathname);
if (matchedRoute?.id === "/session-replaced" && routeParams["**"] === undefined) {
	const rootElement = document.getElementById("root");
	if (rootElement === null) throw new Error("Serakki root element is missing.");
	const native = window.serakki;
	createRoot(rootElement).render(
		<SessionReplacedView
			onContinueFn={() =>
				void router.navigate({
					to: "/",
					reloadDocument: true,
					ignoreBlocker: true,
				})
			}
			onCloseFn={native === undefined ? undefined : () => native.lifecycle.forceCloseFn()}
		/>,
	);
} else {
	const apiUrl = import.meta.env.VITE_SERAKKI_API_URL ?? new URL("/api", document.URL).href;
	Effect.runSync(
		RendererRuntime.installFx(
			window.serakki === undefined
				? BrowserRendererLayer(apiUrl)
				: ElectronRendererLayer(apiUrl),
		),
	);
	if (window.serakki === undefined)
		window.addEventListener("pagehide", (event) => {
			if (event.persisted) return;
			void RendererRuntime.dispose().catch((cause) =>
				console.error("Serakki could not finish the browser session.", cause),
			);
		});
	void RendererRuntime.runPromise(
		bootstrapRendererFx(router).pipe(Effect.provideService(Scope.Scope, RendererRuntime.scope)),
	).catch((cause) => {
		console.error("Serakki renderer fatal surface could not render.", cause);
	});
}
