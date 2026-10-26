import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import type { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";
import type { PackTitleTranslationsSchema } from "~/pack-translation/schema/PackTitleTranslationsSchema";

type GameDirectorySource = "bundled" | "user";

/** Descriptor derived from a validated package payload and its installation source. */
export interface GameDirectoryDescriptor {
	readonly packageId: string;
	readonly contentHash: string;
	readonly title: string;
	readonly titleTranslations?: PackTitleTranslationsSchema.Type;
	readonly iconUrl?: MediaUrl;
	readonly version: GameVersionSchema.Type;
	readonly serakki: SerakkiVersionSchema.Type;
	readonly projectRevision: number;
	readonly source: GameDirectorySource;
	/** Host designation of the fixed bundled default directory slot, inherited by its user override. */
	readonly isDefault?: boolean;
	readonly overridesBundled?: boolean;
	readonly filename?: string;
}
