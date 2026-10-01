import { Effect, Scope } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { bootstrapRendererFx } from "~/renderer-bootstrap/ui/bootstrapRendererFx";
import "~/launcher/ui/launcher.css";
import "~/main.css";

Effect.runSync(RendererRuntime.installFx(ElectronRendererLayer));

void RendererRuntime.runPromise(
	bootstrapRendererFx().pipe(Effect.provideService(Scope.Scope, RendererRuntime.scope)),
).catch((cause) => {
	console.error("Serakki renderer fatal surface could not render.", cause);
});
