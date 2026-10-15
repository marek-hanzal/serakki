import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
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
		ResourceDescriptorSchema.Type & {
			readonly size: number;
			readonly version: string;
			readonly metadata: ResourceMetadataSchema.Type;
		}
	>;
	readonly json: number;
	readonly diagnostics: GameDiagnosticsSchema.Type;
}
