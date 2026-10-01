import { Effect, Scope } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { bootstrapRendererFx } from "~/renderer-bootstrap/ui/bootstrapRendererFx";
import "~/launcher/ui/launcher.css";
import "~/main.css";

void RendererRuntime.runPromise(
	bootstrapRendererFx().pipe(Effect.provideService(Scope.Scope, RendererRuntime.scope)),
).catch((cause) => {
	console.error("Serakki renderer fatal surface could not render.", cause);
});
