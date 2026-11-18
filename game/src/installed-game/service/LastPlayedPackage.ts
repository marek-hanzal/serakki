import type { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { Context, type Effect } from "effect";
import type { LastPackageIdError } from "~/installed-game/error/LastPackageIdError";

/** The selected durable launcher preference, independent of any live Game session. */
export interface LastPlayedPackage {
	readonly readFx: Effect.Effect<OpaqueIdSchema.Type | null, LastPackageIdError>;
	readonly writeFx: (packageId: OpaqueIdSchema.Type) => Effect.Effect<void, LastPackageIdError>;
}
export const LastPlayedPackage = Context.Service<LastPlayedPackage>("LastPlayedPackage");
