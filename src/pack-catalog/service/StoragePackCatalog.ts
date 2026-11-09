import type { Effect } from "effect";
import type { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import type { PackCatalogSchema } from "../schema/PackCatalogSchema";
import type { PackChannelSchema } from "../schema/PackChannelSchema";
import type { PackCatalogError } from "../error/PackCatalogError";

export namespace StoragePackCatalog {
	/** Exclusions win for every project. Omitted include admits all remaining entries. */
	export interface ProjectFilter {
		readonly include?: readonly string[];
		readonly exclude?: readonly string[];
	}
	export interface Pack {
		readonly pack: GamePackSchema.Type;
		readonly hash: string;
		readonly packUrl: string;
	}
	export interface Source {
		readonly url: string;
		readonly channel: PackChannelSchema.Type["channel"];
		readonly packs: readonly Pack[];
	}
}

/** Exact operator-configured origins contain packs validated before publication. */
export interface StoragePackCatalog {
	readonly sources: readonly string[];
	readonly readSourceFx: (
		url: string,
		projects?: StoragePackCatalog.ProjectFilter,
	) => Effect.Effect<StoragePackCatalog.Source, PackCatalogError>;
	readonly readProjectFx: (
		url: string,
		projectId: string,
	) => Effect.Effect<StoragePackCatalog.Pack | undefined, PackCatalogError>;
	readonly readFx: (url: string) => Effect.Effect<PackCatalogSchema.Type, PackCatalogError>;
}
