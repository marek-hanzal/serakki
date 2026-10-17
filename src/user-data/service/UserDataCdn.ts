import { Context, type Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { UserDataAccessError } from "~/user-data/error/UserDataAccessError";
import type { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";

/** The admitted account selects the directory; callers cannot supply a path or expiry. */
export interface UserDataCdn {
	readonly issueAccessFx: (
		userId: IdSchema.Type,
	) => Effect.Effect<BunnyDirectoryAccessSchema.Type, UserDataAccessError>;
}

export const UserDataCdn = Context.Service<UserDataCdn>("UserDataCdn");
