export namespace readMarkdownResourceFn {
	export interface Reference {
		readonly resourceType: "artwork" | "image";
		readonly resourceUid: number;
	}
}

/** Markdown URLs carry the semantic type and URI-encoded exact resource identity. */
export const readMarkdownResourceFn = (
	url: string,
): readMarkdownResourceFn.Reference | undefined => {
	const resourceType = url.slice(0, url.indexOf(":"));
	if (resourceType !== "artwork" && resourceType !== "image") return undefined;
	const identity = url.slice(resourceType.length + 1);
	let decoded: string;
	try {
		decoded = decodeURIComponent(identity);
	} catch {
		return undefined;
	}
	const parsed = IdKeySchema.safeParse(decoded);
	return parsed.success
		? {
				resourceType,
				resourceUid: parsed.data,
			}
		: undefined;
};
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
