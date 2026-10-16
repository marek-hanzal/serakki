import { Context, type Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import type { RemoteFileAccessSchema } from "~/remote-filesystem/schema/RemoteFileAccessSchema";

/** Server credentials sign one operation under the authenticated account's directory. */
export interface UserDataFileSigner {
	readonly signFx: (
		userId: IdSchema.Type,
		request: RemoteFileRequestSchema.Type,
	) => Effect.Effect<RemoteFileAccessSchema.Type, unknown>;
}

export const UserDataFileSigner = Context.Service<UserDataFileSigner>("UserDataFileSigner");
