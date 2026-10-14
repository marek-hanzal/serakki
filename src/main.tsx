import { Effect, Scope } from "effect";
import { createRoot } from "react-dom/client";
import { SessionReplacedView } from "~/application-shell/ui/SessionReplacedView";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { BrowserRendererLayer } from "~/application-runtime/layer/BrowserRendererLayer";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { bootstrapRendererFx } from "~/renderer-bootstrap/ui/bootstrapRendererFx";
import "~/launcher/ui/launcher.css";
import "~/main.css";

if (window.location.pathname === "/session-replaced") {
	const rootElement = document.getElementById("root");
	if (rootElement === null) throw new Error("Serakki root element is missing.");
	const native = window.serakki;
	createRoot(rootElement).render(
		<SessionReplacedView
			onCloseFn={native === undefined ? undefined : () => native.lifecycle.forceCloseFn()}
		/>,
	);
} else {
	Effect.runSync(
		RendererRuntime.installFx(
			window.serakki === undefined ? BrowserRendererLayer : ElectronRendererLayer,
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
		bootstrapRendererFx().pipe(Effect.provideService(Scope.Scope, RendererRuntime.scope)),
	).catch((cause) => {
		console.error("Serakki renderer fatal surface could not render.", cause);
	});
}
