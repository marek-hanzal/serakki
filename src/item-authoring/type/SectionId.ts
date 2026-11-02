const SectionIds = [
	"identity",
	"groups",
	"artwork",
	"lighting",
	"apply",
	"receive",
	"rulesets",
	"conditions",
	"counters",
	"lines",
	"production",
	"interval",
	"lifetime",
	"reactions",
	"connections",
	"diagnostics",
	"chain",
	"paths",
	"notes",
	"delete",
] as const;

export type SectionId = (typeof SectionIds)[number];
