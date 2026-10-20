/** Exact authored names are the website's slots; ambiguous names admit no session. */
export const websiteBoardSlots = [
	"home-01",
	"home-02",
	"gameplay",
] as const;
export type websiteBoardSlots = (typeof websiteBoardSlots)[number];
