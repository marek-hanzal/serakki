import { Context, type Effect } from "effect";
import type { RuntimeIdentityExhaustedError } from "~/runtime-identity/error/RuntimeIdentityExhaustedError";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

/** One session owner, deliberately outside world/RNG transaction rollback. */
export class RuntimeIdAllocatorFx extends Context.Service<
	RuntimeIdAllocatorFx,
	RuntimeIdAllocatorFx.Service
>()("RuntimeIdAllocatorFx") {}

export namespace RuntimeIdAllocatorFx {
	export interface Service {
		readonly issue: Effect.Effect<RuntimeIdSchema.Type, RuntimeIdentityExhaustedError>;
		readonly readCursor: Effect.Effect<number>;
	}
}
