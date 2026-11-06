import type { PackTranslationsSchema } from "~/pack-translation/schema/PackTranslationsSchema";

/** Translation targets keep their authored Line identity through optimization. */
export const readTranslatedLineUidsFn = (translations: PackTranslationsSchema.Type | undefined) => {
	const uids = new Set<string>();
	for (const entries of Object.values(translations ?? {}))
		for (const { target } of entries) if (target.type === "line") uids.add(target.lineUid);
	return uids;
};
