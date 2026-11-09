import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";

export const builtIn: GameDirectoryFileSchema.Type = {
	packageId: "serakki",
	filename: "default",
	contentHash: "a".repeat(64),
	title: "Serakki",
	version: "1.0",
	serakki: "1.0.0",
	projectRevision: 1,
	source: "bundled",
	overridesBundled: false,
};

export const imported: GameDirectoryFileSchema.Type = {
	packageId: "b".repeat(64),
	filename: "imported",
	contentHash: "b".repeat(64),
	title: "Imported",
	version: "1.0",
	serakki: "1.0.0",
	projectRevision: 1,
	source: "user",
	overridesBundled: false,
};
