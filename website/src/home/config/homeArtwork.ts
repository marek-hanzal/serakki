import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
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
	cow: [
		{
			source: readWebsiteImageSourceFn("world-pickaxe"),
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
