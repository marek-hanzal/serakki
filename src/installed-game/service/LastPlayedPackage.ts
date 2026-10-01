import { Context, type Effect } from "effect";
import type { LastPackageIdSchema } from "~electron/contract/launcher/LastPackageIdSchema";
import type { LastPackageIdError } from "~/installed-game/error/LastPackageIdError";

/** The selected durable launcher preference, independent of any live Game session. */
export interface LastPlayedPackage {
	readonly readFx: Effect.Effect<LastPackageIdSchema.Type | null, LastPackageIdError>;
	readonly writeFx: (
		packageId: LastPackageIdSchema.Type,
	) => Effect.Effect<void, LastPackageIdError>;
}
export const LastPlayedPackage = Context.Service<LastPlayedPackage>("LastPlayedPackage");
