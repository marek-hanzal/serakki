const SectionIds = [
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
