import { readWebsiteImageSourceFn } from "~/site-playground/fn/readWebsiteImageSourceFn";

export const cropVariants = [
	{
		source: readWebsiteImageSourceFn("world-corn"),
	},
	{
		source: readWebsiteImageSourceFn("world-pumpkin"),
	},
	{
		source: readWebsiteImageSourceFn("world-grapes"),
	},
];
