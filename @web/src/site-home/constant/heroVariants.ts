import { readWebsiteImageSourceFn } from "~web/site-playground/fn/readWebsiteImageSourceFn";

export const heroVariants = {
	portal: [
		{
			source: readWebsiteImageSourceFn("world-mining-portal"),
		},
	],
	camp: [
		{
			source: readWebsiteImageSourceFn("world-gem-mine"),
		},
	],
	detail: [
		{
			source: readWebsiteImageSourceFn("world-stone-deposit"),
		},
	],
};
