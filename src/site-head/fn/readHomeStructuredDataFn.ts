import { homeProductFacts } from "~/site-home/constant/homeProductFacts";
import { siteIdentity } from "~/site-head/config/siteIdentity";

/** The public Mini offer retains its claim destination through account registration. */
export function readHomeStructuredDataFn() {
	const url = `${siteIdentity.origin}/`;
	const creator = {
		"@id": `${url}#creator`,
	};
	const mini = {
		"@id": `${url}#mini`,
	};
	const game = {
		"@id": `${url}#serakki`,
	};
	const image = new URL(siteIdentity.socialImagePath.slice(1), siteIdentity.assetBaseUrl).href;
	const primaryImage = {
		"@id": `${url}#primary-image`,
	};
	return {
		"@context": "https://schema.org",
		"@graph": [
			{
				"@type": "WebPage",
				"@id": `${url}#webpage`,
				url,
				name: siteIdentity.homeTitle,
				description: siteIdentity.description,
				inLanguage: "en",
				isPartOf: {
					"@id": `${url}#website`,
				},
				primaryImageOfPage: primaryImage,
				about: [
					mini,
					game,
				],
			},
			{
				"@type": "ImageObject",
				...primaryImage,
				url: image,
				contentUrl: image,
				width: siteIdentity.socialImageWidth,
				height: siteIdentity.socialImageHeight,
				caption: siteIdentity.socialImageDescription,
			},
			{
				"@type": "WebSite",
				"@id": `${url}#website`,
				name: "Serakki",
				url,
				description: siteIdentity.description,
				inLanguage: "en",
				creator,
				about: [
					mini,
					game,
				],
				sameAs: [
					siteIdentity.youtube,
				],
			},
			{
				"@type": "Person",
				...creator,
				name: siteIdentity.author,
			},
			{
				"@type": [
					"VideoGame",
					"SoftwareApplication",
				],
				...mini,
				name: "Serakki Mini",
				url,
				description: homeProductFacts.comparison.mini.description,
				image: new URL(siteIdentity.miniImagePath.slice(1), siteIdentity.assetBaseUrl).href,
				creator,
				applicationCategory: "GameApplication",
				operatingSystem: "Desktop web browser",
				isAccessibleForFree: true,
				offers: {
					"@type": "Offer",
					price: 0,
					url: `${siteIdentity.origin}/register?return=${encodeURIComponent(homeProductFacts.account.destination)}`,
				},
				license: `${url}legal/license/`,
			},
			{
				"@type": "VideoGame",
				...game,
				name: "Serakki",
				url,
				description: [
					homeProductFacts.experienceStatus,
					...homeProductFacts.experienceFeatures.map(
						(feature) => `${feature.title}: ${feature.description}`,
					),
				].join(" "),
				image,
				creator,
				license: `${url}legal/license/`,
			},
		],
	};
}
