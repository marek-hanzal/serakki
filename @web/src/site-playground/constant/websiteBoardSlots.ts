/** Public Board route slots; site.json binds each to an authored Space UID. */
export const websiteBoardSlots = [
	"home-01",
	"home-02",
	"gameplay",
] as const;
export type websiteBoardSlots = (typeof websiteBoardSlots)[number];
