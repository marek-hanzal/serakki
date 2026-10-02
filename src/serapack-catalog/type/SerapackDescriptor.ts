import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import type { SerapackProvenanceSchema } from "~/serapack-artifact/schema/SerapackProvenanceSchema";
import type { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import type { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";

type SerapackSource = "bundled" | "user";

/** Descriptor derived from a validated package payload and its soft release provenance. */
export interface SerapackDescriptor {
	readonly packageId: string;
	readonly contentHash: string;
	readonly title: string;
	readonly runtime: GameRuntimeEnumSchema.Type;
	readonly iconUrl?: string;
	readonly version: GameVersionSchema.Type;
	readonly serakki: SerakkiVersionSchema.Type;
	readonly projectRevision: number;
	readonly provenance: SerapackProvenanceSchema.Type;
	readonly source: SerapackSource;
	/** Host designation of the fixed bundled game.serapack slot, inherited by its user override. */
	readonly isDefault?: boolean;
	readonly overridesBundled?: boolean;
	readonly filename?: string;
}
