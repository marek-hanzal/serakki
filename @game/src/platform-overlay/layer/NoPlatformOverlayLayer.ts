import { Effect, Layer } from "effect";
import { PlatformOverlayError } from "../error/PlatformOverlayError";
import { PlatformOverlay } from "../service/PlatformOverlay";

export const NoPlatformOverlayLayer = Layer.succeed(PlatformOverlay, {
	readFx: Effect.succeed({
		type: "absent",
	} as const),
	openFx: () =>
		Effect.fail(
			new PlatformOverlayError({
				message: "No platform overlay is selected.",
			}),
		),
});
