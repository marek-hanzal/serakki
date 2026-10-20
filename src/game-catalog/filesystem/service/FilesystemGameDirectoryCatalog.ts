import { Effect } from "effect";
import { type GameBackend } from "~/game-catalog/service/GameBackend";
import { type FilesystemGameResourceLocation } from "~/game-catalog/filesystem/type/FilesystemGameResourceLocation";
export interface FilesystemGameDirectoryCatalog extends GameBackend {
	readonly releaseConsumerFx: (consumerId: string) => Effect.Effect<void>;
	readonly closeFx: Effect.Effect<void>;
	readonly readResourceFn: (
		sessionId: string,
		resourceUid: string,
	) => FilesystemGameResourceLocation | undefined;
}
