import { Effect, Scope } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { BrowserRendererLayer } from "~/application-runtime/layer/BrowserRendererLayer";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { bootstrapRendererFx } from "~/renderer-bootstrap/ui/bootstrapRendererFx";
import "~/launcher/ui/launcher.css";
import "~/main.css";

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
