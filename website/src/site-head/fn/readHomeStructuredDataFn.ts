import { miniDownloadPlatforms } from "../../download/config/miniDownloadPlatforms";
import { homeProductFacts } from "../../home/config/homeProductFacts";
import { siteIdentity } from "../config/siteIdentity";

/** Mini is available for free; the full game has no published offer or rating. */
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
	const image = `${siteIdentity.origin}${siteIdentity.socialImagePath}`;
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
				description: homeProductFacts.miniBoundary,
				image: `${siteIdentity.origin}${siteIdentity.miniImagePath}`,
				creator,
				applicationCategory: "GameApplication",
				operatingSystem: miniDownloadPlatforms.map((platform) =>
					platform.name === "Mac" ? "macOS" : platform.name,
				),
				downloadUrl: miniDownloadPlatforms.map((platform) => platform.href),
				isAccessibleForFree: true,
				offers: {
					"@type": "Offer",
					price: 0,
					url: `${url}#download`,
				},
				license: `${url}license/`,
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
				license: `${url}license/`,
			},
		],
	};
}
