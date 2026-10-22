import { homeProductFacts } from "~/site-home/constant/homeProductFacts";
import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";
import { siteImages } from "~/site-head/constant/siteImages";

/** The public Mini offer retains its claim destination through account registration. */
export function readHomeStructuredDataFn() {
	const url = `${serakkiIdentity.origin}/`;
	const creator = {
		"@id": `${url}#creator`,
	};
	const mini = {
		"@id": `${url}#mini`,
	};
	const game = {
		"@id": `${url}#serakki`,
	};
	const image = new URL(siteImages.socialImagePath.slice(1), siteImages.assetBaseUrl).href;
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
				name: homeProductFacts.homeTitle,
				description: homeProductFacts.description,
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
				width: siteImages.socialImageWidth,
				height: siteImages.socialImageHeight,
				caption: siteImages.socialImageDescription,
			},
			{
				"@type": "WebSite",
				"@id": `${url}#website`,
				name: "Serakki",
				url,
				description: homeProductFacts.description,
				inLanguage: "en",
				creator,
				about: [
					mini,
					game,
				],
				sameAs: [
					serakkiIdentity.youtube,
					serakkiIdentity.x,
				],
			},
			{
				"@type": "Person",
				...creator,
				name: serakkiIdentity.author,
			},
			{
				"@type": [
					"VideoGame",
					"SoftwareApplication",
				],
				...mini,
				name: "Serakki Mini",
				url,
				description: `${homeProductFacts.comparison.mini.description} ${homeProductFacts.comparison.mini.included}`,
				image: new URL(siteImages.miniImagePath.slice(1), siteImages.assetBaseUrl).href,
				creator,
				applicationCategory: "GameApplication",
				operatingSystem: "Windows, macOS, Linux, desktop web browser",
				isAccessibleForFree: true,
				offers: {
					"@type": "Offer",
					price: 0,
					url: `${serakkiIdentity.origin}/register?return=${encodeURIComponent(homeProductFacts.account.destination)}`,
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
					homeProductFacts.hosting.included,
					homeProductFacts.hosting.availability,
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
