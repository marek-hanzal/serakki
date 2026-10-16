import { Context, type Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { UserDataAccessError } from "~/user-data/error/UserDataAccessError";
import type { UserDataAccessSchema } from "~/user-data/schema/UserDataAccessSchema";

/** The admitted account selects the directory; callers cannot supply a path or expiry. */
export interface UserDataCdn {
	readonly issueAccessFx: (
		userId: IdSchema.Type,
	) => Effect.Effect<UserDataAccessSchema.Type, UserDataAccessError>;
}

export const UserDataCdn = Context.Service<UserDataCdn>("UserDataCdn");
