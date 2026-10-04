import { siteIdentity } from "../config/siteIdentity";

export function readPageHeadFn(path: string, title: string, description: string) {
	const url = `${siteIdentity.origin}${path}`;
	const image = `${siteIdentity.origin}/media/hero-social.jpg`;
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
				content: "image/jpeg",
			},
			{
				property: "og:image:width",
				content: "1200",
			},
			{
				property: "og:image:height",
				content: "785",
			},
			{
				property: "og:image:alt",
				content: "Serakki fantasy artwork with pink-maned unicorns and golden machinery.",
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
				content: "Serakki fantasy artwork with pink-maned unicorns and golden machinery.",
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
			{
				rel: "alternate",
				type: "text/markdown",
				href: `${path}index.md`,
			},
		],
	};
}
