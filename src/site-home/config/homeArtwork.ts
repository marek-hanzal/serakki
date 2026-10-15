import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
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

export const companionVariants = [
	{
		source: readWebsiteImageSourceFn("world-well-fed-beagle"),
	},
	{
		source: readWebsiteImageSourceFn("world-beagle"),
		backgroundSource: readWebsiteImageSourceFn("world-bio-waste"),
	},
];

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

export const buildingVariants = [
	{
		source: readWebsiteImageSourceFn("world-house"),
	},
	{
		source: readWebsiteImageSourceFn("world-vegetable-farm"),
	},
	{
		source: readWebsiteImageSourceFn("world-magic-forge"),
	},
	{
		source: readWebsiteImageSourceFn("world-food-market"),
	},
	{
		source: readWebsiteImageSourceFn("world-gem-mine"),
	},
];
