import { readItemSearchTermsFn } from "~/item-definition/fn/readItemSearchTermsFn";
import { useCallback, useMemo } from "react";

import { useEditorProject, useEditorProjectSearch } from "~/authoring-session/ui/useEditorProject";
import type { EditorSearchOption } from "~/editor-control/ui/EditorSearchCombobox";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

const includeEveryItemFn = (_item: ItemSchema.Type) => true;

/** Builds one canonical-item Fuse corpus used by every item reference picker. */
export const useEditorItemSearchOptions = (
	includeItemFn: (item: ItemSchema.Type) => boolean = includeEveryItemFn,
) => {
	const project = useEditorProject();
	const search = useEditorProjectSearch();
	const items = project.config.itemById;
	const searchFn = useCallback(
		(query: string) => search.searchItemsFn(query).map(({ uid }) => uid),
		[
			search,
		],
	);
	const options = useMemo(
		() =>
			search
				.searchItemsFn("")
				.filter(includeItemFn)
				.map(
					(item) =>
						({
							id: item.uid,
							label: item.title,
							...readItemSearchTermsFn(item),
						}) satisfies EditorSearchOption,
				),
		[
			includeItemFn,
			search,
		],
	);
	return {
		items,
		options,
		searchFn,
	};
};

/** Resolves one canonical item reference into compact select-option copy. */
export const useEditorItemOptionLabel = () => {
	const project = useEditorProject();
	const items = project.config.itemById;
	return useCallback(
		(itemUid: string, fallback: string) => {
			if (itemUid.length === 0) return fallback;
			const title = items.get(itemUid)?.title;
			return title === undefined || title.length === 0 ? fallback : title;
		},
		[
			items,
		],
	);
};
