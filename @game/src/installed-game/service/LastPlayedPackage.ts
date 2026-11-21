import type { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { Context, type Effect } from "effect";
import type { LastPackageIdError } from "~/installed-game/error/LastPackageIdError";
import type { PreferenceError } from "~/application-settings/error/PreferenceError";

/**
 * The durable last selected package, independent of any live Game session. The backend owns it
 * as a stored preference (`PreferenceError`); the renderer reaches it over HTTP (`LastPackageIdError`).
 */
export interface LastPlayedPackage {
	readonly readFx: Effect.Effect<
		OpaqueIdSchema.Type | null,
		LastPackageIdError | PreferenceError
	>;
	readonly writeFx: (
		packageId: OpaqueIdSchema.Type,
	) => Effect.Effect<void, LastPackageIdError | PreferenceError>;
}
export const LastPlayedPackage = Context.Service<LastPlayedPackage>("LastPlayedPackage");
