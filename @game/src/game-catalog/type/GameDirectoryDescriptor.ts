import type { SerakkiVersionSchema } from "~/release/schema/SerakkiVersionSchema";
import type { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";
import type { PackTitleTranslationsSchema } from "~/pack-translation/schema/PackTitleTranslationsSchema";

type GameDirectorySource = "bundled" | "user";

/** Catalog projection of one admitted package directory and its installation source. */
export interface GameDirectoryDescriptor {
	readonly packageId: string;
	readonly contentHash: string;
	readonly title: string;
	readonly titleTranslations?: PackTitleTranslationsSchema.Type;
	readonly iconUrl?: string;
	readonly version: GameVersionSchema.Type;
	readonly serakki: SerakkiVersionSchema.Type;
	readonly source: GameDirectorySource;
}

export namespace GameDirectoryDescriptor {
	/** One catalog listing entry; only the listing knows the bundled default slot and user overrides. */
	export interface Listed extends GameDirectoryDescriptor {
		/** Host designation of the fixed bundled default directory slot, inherited by its user override. */
		readonly isDefault: boolean;
		readonly overridesBundled: boolean;
	}
}
