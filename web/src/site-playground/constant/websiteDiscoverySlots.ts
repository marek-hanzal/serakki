/** Exact Item titles select the four slots; description and Artwork stay authored together. */
export const websiteDiscoverySlots = [
	"discovery-01",
	"discovery-02",
	"discovery-03",
	"discovery-04",
] as const;
export type websiteDiscoverySlots = (typeof websiteDiscoverySlots)[number];
