import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ResourceDescriptor } from "~/game-config-resource/type/ResourceDescriptor";
import type { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";

/** One admitted compiled game; media bodies remain lazy and outside configuration. */
export interface GameDirectory {
	readonly root: string;
	readonly config: GameConfigSchema.Type;
	readonly packageId: string;
	readonly version: string;
	readonly serakki: string;
	readonly projectRevision: number;
	readonly contentHash: string;
	readonly resources: ReadonlyArray<
		ResourceDescriptor & {
			readonly size: number;
			readonly version: string;
			readonly metadata: ResourceMetadataSchema.Type;
		}
	>;
}
