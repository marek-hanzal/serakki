const SectionIds = [
	"identity",
	"artwork",
	"lighting",
	"merges",
	"rulesets",
	"conditions",
	"influences",
	"lines",
	"production",
	"interval",
	"lifetime",
	"connections",
	"chain",
	"paths",
	"notes",
	"delete",
] as const;

export type SectionId = (typeof SectionIds)[number];
