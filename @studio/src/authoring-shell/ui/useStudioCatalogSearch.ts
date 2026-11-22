import { useMemo, useState } from "react";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { useDebouncedSearchQuery } from "~/primitive/ui/useDebouncedSearchQuery";

export namespace useStudioCatalogSearch {
	export interface Entry {
		readonly uid: number;
		readonly title: string;
	}
	export interface Output<Value> {
		/** The typed query, shown in the search box. */
		readonly query: string;
		/** The debounced query that `matches` reflect. */
		readonly settledQuery: string;
		/** Name order without a query; a settled query ranks by search relevance and breaks ties by name. */
		readonly matches: readonly Value[];
		readonly changeQueryFn: (query: string) => void;
	}
}

/** Holds one catalogue page's local search; entries match by title or UID. */
export const useStudioCatalogSearch = <Value extends useStudioCatalogSearch.Entry>(
	entries: readonly Value[],
): useStudioCatalogSearch.Output<Value> => {
	const [query, setQueryFn] = useState("");
	const search = useDebouncedSearchQuery(query);
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: entries
					.toSorted(
						(left, right) =>
							left.title.localeCompare(right.title, undefined, {
								sensitivity: "base",
							}) || left.uid - right.uid,
					)
					.map((value) => ({
						value,
						terms: [
							value.title,
						],
						identityTerms: [
							value.uid,
						],
					})),
			}),
		[
			entries,
		],
	);
	const matches = useMemo(
		() => searchFn(search),
		[
			searchFn,
			search,
		],
	);
	return {
		query,
		settledQuery: search,
		matches,
		changeQueryFn: setQueryFn,
	};
};
