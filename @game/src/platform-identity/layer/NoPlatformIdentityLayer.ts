import { Effect, Layer } from "effect";
import { PlatformIdentity } from "../service/PlatformIdentity";

export const NoPlatformIdentityLayer = Layer.succeed(PlatformIdentity, {
	readFx: Effect.succeed({
		type: "absent",
	} as const),
});
