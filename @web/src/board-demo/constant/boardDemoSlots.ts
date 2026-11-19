/** Public Board route slots; site.json binds each to an authored Space UID. */
export const boardDemoSlots = [
	"home-01",
	"home-02",
	"gameplay",
] as const;
export type boardDemoSlots = (typeof boardDemoSlots)[number];
