import type { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";

export interface EditorBuildMajorUpdateConfirmation {
	readonly installedContentHash: string;
	readonly installedVersion: GameVersionSchema.Type;
	readonly targetContentHash: string;
	readonly targetVersion: GameVersionSchema.Type;
}
