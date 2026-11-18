import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";
import { siteImages } from "~web/site-head/constant/siteImages";

export function readPageHeadFn(path: string, title: string, description: string) {
	const url = `${serakkiIdentity.origin}${path}`;
	const image = new URL(siteImages.socialImagePath.slice(1), siteImages.assetBaseUrl).href;
	return {
		meta: [
			{
				title,
			},
			{
				name: "description",
				content: description,
			},
			{
				property: "og:type",
				content: "website",
			},
			{
				property: "og:site_name",
				content: "Serakki",
			},
			{
				property: "og:locale",
				content: "en_US",
			},
			{
				property: "og:title",
				content: title,
			},
			{
				property: "og:description",
				content: description,
			},
			{
				property: "og:url",
				content: url,
			},
			{
				property: "og:image",
				content: image,
			},
			{
				property: "og:image:type",
				content: "image/png",
			},
			{
				property: "og:image:width",
				content: String(siteImages.socialImageWidth),
			},
			{
				property: "og:image:height",
				content: String(siteImages.socialImageHeight),
			},
			{
				property: "og:image:alt",
				content: siteImages.socialImageDescription,
			},
			{
				name: "twitter:card",
				content: "summary_large_image",
			},
			{
				name: "twitter:title",
				content: title,
			},
			{
				name: "twitter:description",
				content: description,
			},
			{
				name: "twitter:image",
				content: image,
			},
			{
				name: "twitter:image:alt",
				content: siteImages.socialImageDescription,
			},
		],
		links: [
			{
				rel: "canonical",
				href: url,
			},
			{
				rel: "describedby",
				type: "text/plain",
				href: "/llms.txt",
			},
			...(path === "/"
				? [
						{
							rel: "alternate",
							type: "text/plain",
							href: "/llms-full.txt",
						},
					]
				: []),
		],
	};
}
