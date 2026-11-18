/** Resolve article and media links for the public HTML wiki reader. */
export const readWikiUrlFn = (url: string, source: string): string => {
	if (url.startsWith("#")) return url;
	if (url === "" || /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(url)) return url;
	const target = new URL(url, `https://repository.invalid/wiki/${source}.md`);
	const path = target.pathname.slice(1);
	if (path.startsWith("wiki/") && !path.startsWith("wiki/_internal/")) {
		const published = path.replace(/\.md$/i, "");
		return `${published === "wiki/index" ? "/wiki" : `/${published}`}${target.search}${target.hash}`;
	}
	return "";
};
