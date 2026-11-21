import { Effect } from "effect";
import { type GameBackend } from "~/game-catalog/service/GameBackend";
import { type ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
export interface FilesystemGameDirectoryCatalog extends GameBackend {
	readonly releaseConsumerFx: (consumerId: string) => Effect.Effect<void>;
	readonly closeFx: Effect.Effect<void>;
	readonly readResourceFn: (
		sessionId: string,
		resourceUid: number,
	) => FilesystemGameDirectoryCatalog.ResourceLocation | undefined;
}

export namespace FilesystemGameDirectoryCatalog {
	export interface ResourceLocation {
		readonly root: string;
		readonly path: string;
		readonly type: ResourceTypeSchema.Type;
	}
}
