import { readWebsiteImageSourceFn } from "~/site-playground/fn/readWebsiteImageSourceFn";

export const companionVariants = [
	{
		source: readWebsiteImageSourceFn("world-well-fed-beagle"),
	},
	{
		source: readWebsiteImageSourceFn("world-beagle"),
		backgroundSource: readWebsiteImageSourceFn("world-bio-waste"),
	},
];
