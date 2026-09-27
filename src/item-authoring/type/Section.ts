export const SectionIds = [
	"identity",
	"artwork",
	"merges",
	"production",
	"interval",
	"lifetime",
	"units",
	"connections",
	"chain",
	"notes",
	"delete",
] as const;

export type SectionId = (typeof SectionIds)[number];

export type OptionalCapability = "units" | "merges" | "lifetime" | "interval" | "production";

export interface SectionDescriptor {
	readonly id: SectionId;
	readonly label: string;
	readonly shortcut?: string;
}
