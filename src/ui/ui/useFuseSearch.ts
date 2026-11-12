import { useMemo } from "react";

import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";

export namespace useFuseSearch {
	export interface Candidate<Identity extends string> {
		readonly identity: Identity;
		readonly terms: readonly string[];
		readonly identityTerms?: readonly string[];
		readonly descriptionTerms?: readonly string[];
		readonly keywordTerms?: readonly string[];
		readonly relatedTerms?: readonly string[];
	}
}

/** Searches explicit authorized presentation terms while retaining a stable Fuse corpus by identity. */
export const useFuseSearch = <Identity extends string>(
	candidates: readonly useFuseSearch.Candidate<Identity>[],
	query: string,
	searchFn?: (query: string) => readonly Identity[],
): readonly Identity[] => {
	const corpusKey = useMemo(
		() =>
			searchFn === undefined
				? JSON.stringify(
						candidates.map(
							({
								identity,
								terms,
								identityTerms,
								descriptionTerms,
								keywordTerms,
								relatedTerms,
							}) => [
								identity,
								terms,
								identityTerms,
								descriptionTerms,
								keywordTerms,
								relatedTerms,
							],
						),
					)
				: undefined,
		[
			candidates,
			searchFn,
		],
	);
	const hasQuery = query.trim() !== "";
	const fuzzyFn = useMemo(
		() =>
			searchFn ??
			(hasQuery
				? createFuzzySearchFn({
						candidates: candidates.map(
							({
								identity,
								terms,
								identityTerms,
								descriptionTerms,
								keywordTerms,
								relatedTerms,
							}) => ({
								terms,
								identityTerms,
								descriptionTerms,
								keywordTerms,
								relatedTerms,
								value: identity,
							}),
						),
					})
				: undefined),
		[
			hasQuery,
			corpusKey,
			searchFn,
		],
	);
	return useMemo(
		() => (fuzzyFn === undefined ? candidates.map(({ identity }) => identity) : fuzzyFn(query)),
		[
			fuzzyFn,
			query,
			candidates,
		],
	);
};
