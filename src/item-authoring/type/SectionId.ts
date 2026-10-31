const SectionIds = [
	"identity",
	"artwork",
	"lighting",
	"merges",
	"lines",
	"production",
	"interval",
	"lifetime",
	"units",
	"connections",
	"chain",
	"paths",
	"notes",
	"delete",
] as const;

export type SectionId = (typeof SectionIds)[number];
