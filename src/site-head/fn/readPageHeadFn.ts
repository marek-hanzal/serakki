import { siteIdentity } from "~/site-head/config/siteIdentity";

export function readPageHeadFn(path: string, title: string, description: string) {
	const url = `${siteIdentity.origin}${path}`;
	const image = new URL(siteIdentity.socialImagePath.slice(1), siteIdentity.assetBaseUrl).href;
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
				content: String(siteIdentity.socialImageWidth),
			},
			{
				property: "og:image:height",
				content: String(siteIdentity.socialImageHeight),
			},
			{
				property: "og:image:alt",
				content: siteIdentity.socialImageDescription,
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
				content: siteIdentity.socialImageDescription,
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
							type: "text/markdown",
							href: "/index.md",
						},
					]
				: []),
		],
	};
}
