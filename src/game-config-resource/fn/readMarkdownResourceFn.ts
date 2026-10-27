export namespace readMarkdownResourceFn {
	export interface Reference {
		readonly resourceType: "artwork" | "image";
		readonly resourceUid: string;
	}
}

/** Markdown URLs carry the semantic type and URI-encoded exact resource identity. */
export const readMarkdownResourceFn = (
	url: string,
): readMarkdownResourceFn.Reference | undefined => {
	const resourceType = url.slice(0, url.indexOf(":"));
	if (resourceType !== "artwork" && resourceType !== "image") return undefined;
	const identity = url.slice(resourceType.length + 1);
	try {
		return {
			resourceType,
			resourceUid: decodeURIComponent(identity),
		};
	} catch {
		return {
			resourceType,
			resourceUid: identity,
		};
	}
};
