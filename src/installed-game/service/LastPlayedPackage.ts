import { Context, type Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LastPackageIdError } from "~/installed-game/error/LastPackageIdError";

/** The selected durable launcher preference, independent of any live Game session. */
export interface LastPlayedPackage {
	readonly readFx: Effect.Effect<IdSchema.Type | null, LastPackageIdError>;
	readonly writeFx: (packageId: IdSchema.Type) => Effect.Effect<void, LastPackageIdError>;
}
export const LastPlayedPackage = Context.Service<LastPlayedPackage>("LastPlayedPackage");
