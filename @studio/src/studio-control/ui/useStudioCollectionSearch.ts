import { useState } from "react";
import type { StudioSearchOption } from "~studio/studio-control/type/StudioSearchOption";
import { useFuseSearch } from "~/primitive/ui/useFuseSearch";

export namespace useStudioCollectionSearch {
	export interface Props {
		readonly count: number;
		readonly itemLabelFn: (index: number) => string;
		readonly itemSearchTermsFn?: (index: number) => ReadonlyArray<string | number>;
	}

	export interface Output {
		/** Matching rows in search order; each id is the row index. */
		readonly matchingOptions: readonly StudioSearchOption[];
		readonly query: string;
		readonly setQueryFn: (query: string) => void;
	}
}

/**
 * Filters one collection's rows by their label and search terms; the query outlives closing the
 * list. Without `rows` the caller renders its own rows and nothing is searched.
 */
export const useStudioCollectionSearch = (
	rows: useStudioCollectionSearch.Props | undefined,
): useStudioCollectionSearch.Output => {
	const [query, setQueryFn] = useState("");
	const options: readonly StudioSearchOption[] =
		rows === undefined
			? []
			: Array.from(
					{
						length: rows.count,
					},
					(_, index) => {
						const label = rows.itemLabelFn(index);
						return {
							id: String(index),
							label,
							terms: [
								label,
								...(rows.itemSearchTermsFn?.(index) ?? []),
							],
						};
					},
				);
	const matchingIds = useFuseSearch(
		options.map(({ id, ...option }) => ({
			identity: id,
			...option,
		})),
		query,
	);
	const byId = new Map(
		options.map((option) => [
			option.id,
			option,
		]),
	);
	return {
		matchingOptions: matchingIds.flatMap((id) => {
			const option = byId.get(id);
			return option === undefined
				? []
				: [
						option,
					];
		}),
		query,
		setQueryFn,
	};
};
