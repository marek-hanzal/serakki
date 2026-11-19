import { readItemSearchTermsFn } from "~studio/item-definition/fn/readItemSearchTermsFn";
import { useCallback, useMemo } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioProjectSearch } from "~studio/authoring-session/ui/useStudioProjectSearch";
import type { StudioSearchOption } from "~studio/studio-control/type/StudioSearchOption";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

const includeEveryItemFn = (_item: ItemSchema.Type) => true;

/** Builds one canonical-item Fuse corpus used by every item reference picker. */
export const useStudioItemSearchOptions = (
	includeItemFn: (item: ItemSchema.Type) => boolean = includeEveryItemFn,
) => {
	const project = useStudioProject();
	const search = useStudioProjectSearch();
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
						}) satisfies StudioSearchOption,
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
