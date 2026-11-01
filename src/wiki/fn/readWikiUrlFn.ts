/** Resolve public article and media links without exposing local technical sources. */
export const readWikiUrlFn = (
	url: string,
	source: string,
	format: "html" | "markdown" = "html",
): string => {
	if (url.startsWith("#")) return format === "markdown" ? `/wiki/${source}.md${url}` : url;
	if (url === "" || /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(url)) return url;
	const target = new URL(url, `https://repository.invalid/wiki/${source}.md`);
	const path = target.pathname.slice(1);
	if (path.startsWith("wiki/") && !path.startsWith("wiki/_internal/")) {
		const published = format === "markdown" ? path : path.replace(/\.md$/i, "");
		return `${published === "wiki/index" ? "/wiki" : `/${published}`}${target.search}${target.hash}`;
	}
	return "";
};
