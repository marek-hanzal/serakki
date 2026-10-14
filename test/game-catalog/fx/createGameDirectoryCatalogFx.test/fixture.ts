import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";

export const builtIn: GameDirectoryDescriptor = {
	packageId: "serakki",
	contentHash: "a".repeat(64),
	title: "Serakki",
	runtime: "mini" as const,
	version: "1.0",
	serakki: "1",
	projectRevision: 1,
	source: "bundled",
};

export const imported: GameDirectoryDescriptor = {
	packageId: "b".repeat(64),
	contentHash: "b".repeat(64),
	title: "Imported",
	runtime: "mini" as const,
	version: "1.0",
	serakki: "1",
	projectRevision: 1,
	source: "user",
};
