import type { Effect } from "effect";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

/** Complete path grammar below one portable Studio project root. */
export interface ProjectPaths {
	readonly root: string;
	readonly build: string;
	readonly gitignoreFile: string;
	readonly projectFile: string;
	readonly lockFile: string;
	readonly artwork: string;
	readonly image: string;
	readonly artworkFileFx: (resourceUid: string) => Effect.Effect<string, Error, never>;
	readonly imageFileFx: (resourceUid: string) => Effect.Effect<string, Error, never>;
	readonly resourcePackFileFx: (props: {
		readonly uid: string;
		readonly type: "artwork" | "image";
	}) => Effect.Effect<string, Error, never>;
	readonly resourceFileFx: (props: {
		readonly uid: string;
		readonly type: ResourceTypeSchema.Type;
	}) => Effect.Effect<string, Error, never>;
}
