import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";

export const builtIn: GameDirectoryDescriptor.Listed = {
	packageId: "serakki",
	contentHash: "a".repeat(64),
	title: "Serakki",
	version: "1.0",
	serakki: "1.0.0",
	source: "bundled",
	isDefault: true,
	overridesBundled: false,
};

export const imported: GameDirectoryDescriptor.Listed = {
	packageId: "b".repeat(64),
	contentHash: "b".repeat(64),
	title: "Imported",
	version: "1.0",
	serakki: "1.0.0",
	source: "user",
	isDefault: false,
	overridesBundled: false,
};
