/** Repository links stay usable in a published document; co-located media keep their source paths. */
export const readWikiUrlFn = (
	url: string,
	source: string,
	format: "html" | "markdown" = "html",
): string => {
	if (url.startsWith("#")) return format === "markdown" ? `/wiki/${source}.md${url}` : url;
	if (url === "" || /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(url)) return url;
	const target = new URL(url, `https://repository.invalid/wiki/${source}.md`);
	const path = target.pathname.slice(1);
	if (path.startsWith("wiki/")) {
		const published = format === "markdown" ? path : path.replace(/\.md$/i, "");
		return `${published === "wiki/index" ? "/wiki" : `/${published}`}${target.search}${target.hash}`;
	}
	return `https://github.com/marek-hanzal/serakki/blob/main/${path}${target.hash}`;
};
