import type { Effect } from "effect";
import type { PlatformIdentitySchema } from "../schema/PlatformIdentitySchema";
import type { PlatformIdentityError } from "../error/PlatformIdentityError";

export interface PlatformIdentity {
	readonly readFx: Effect.Effect<PlatformIdentitySchema.Type, PlatformIdentityError>;
}
