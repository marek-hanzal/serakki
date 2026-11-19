import type { Effect } from "effect";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

/** Complete path grammar below one portable Studio project root. */
export interface ProjectPaths {
	readonly root: string;
	readonly build: string;
	readonly gitignoreFile: string;
	readonly projectFile: string;
	readonly lockFile: string;
	readonly artworkFileFx: (resourceUid: number) => Effect.Effect<string, Error, never>;
	readonly resourcePackFileFx: (props: {
		readonly uid: number;
		readonly type: "artwork" | "image";
	}) => Effect.Effect<string, Error, never>;
	readonly resourceFileFx: (
		props: ProjectPaths.ResourceFileProps,
	) => Effect.Effect<string, Error, never>;
}

export namespace ProjectPaths {
	export interface ResourceFileProps {
		readonly uid: number;
		readonly type: ResourceTypeSchema.Type;
	}
}
