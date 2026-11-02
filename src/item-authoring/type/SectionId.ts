const SectionIds = [
	"identity",
	"groups",
	"artwork",
	"lighting",
	"interactions",
	"rulesets",
	"conditions",
	"influences",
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
