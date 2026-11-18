import { Context, type Effect } from "effect";
import type { PlatformOverlayError } from "../error/PlatformOverlayError";
import type { PlatformOverlayDestinationSchema } from "../schema/PlatformOverlayDestinationSchema";
import type { PlatformOverlaySchema } from "../schema/PlatformOverlaySchema";

/** An open command requests the provider UI; only its native callback confirms activation. */
export interface PlatformOverlay {
	readonly readFx: Effect.Effect<PlatformOverlaySchema.Type, PlatformOverlayError>;
	readonly openFx: (
		destination: PlatformOverlayDestinationSchema.Type,
	) => Effect.Effect<void, PlatformOverlayError>;
}
export const PlatformOverlay = Context.Service<PlatformOverlay>("PlatformOverlay");
