import Fuse from "fuse.js";
import type { FuseResult, IFuseOptions } from "fuse.js";

export namespace createFuzzySearchFn {
	export interface Candidate<Value> {
		readonly terms: readonly (string | number)[];
		readonly identityTerms?: readonly (string | number)[];
		readonly descriptionTerms?: readonly (string | number)[];
		readonly keywordTerms?: readonly (string | number)[];
		readonly relatedTerms?: readonly (string | number)[];
		readonly value: Value;
	}

	export type Options<Value> = Omit<IFuseOptions<Candidate<Value>>, "includeScore" | "keys">;
}

interface IndexedFuzzySearchCandidate<Value> extends createFuzzySearchFn.Candidate<Value> {
	readonly order: number;
}

const normalizeExactTermFn = (value: string | number) => String(value).trim().toLowerCase();

const compareSearchResultFn = <
	Value extends {
		readonly order: number;
	},
>(
	first: FuseResult<Value>,
	second: FuseResult<Value>,
) => (first.score ?? 1) - (second.score ?? 1) || first.item.order - second.item.order;

/** Builds the canonical exact-first Fuse search over explicit caller-owned terms. */
export const createFuzzySearchFn = <Value>({
	candidates,
	options,
}: {
	readonly candidates: readonly createFuzzySearchFn.Candidate<Value>[];
	readonly options?: createFuzzySearchFn.Options<Value>;
}) => {
	const documents: readonly IndexedFuzzySearchCandidate<Value>[] = candidates.map(
		(candidate, order) => ({
			...candidate,
			terms: candidate.terms.map(String),
			identityTerms: candidate.identityTerms?.map(String),
			descriptionTerms: candidate.descriptionTerms?.map(String),
			keywordTerms: candidate.keywordTerms?.map(String),
			relatedTerms: candidate.relatedTerms?.map(String),
			order,
		}),
	);
	const fuse = new Fuse(documents, {
		threshold: 0.28,
		ignoreLocation: true,
		useTokenSearch: true,
		tokenMatch: "all",
		...options,
		// Keep item title, identity, description and aliases distinct while retaining primary-term priority elsewhere.
		keys: [
			{
				name: "terms",
				weight: 0.4,
			},
			{
				name: "identityTerms",
				weight: 0.2,
			},
			{
				name: "descriptionTerms",
				weight: 0.16,
			},
			{
				name: "keywordTerms",
				weight: 0.14,
			},
			{
				name: "relatedTerms",
				weight: 0.1,
			},
		],
		includeScore: true,
	});
	return (query: string): readonly Value[] => {
		const normalizedQuery = query.trim();
		if (normalizedQuery === "") return documents.map(({ value }) => value);
		const exactQuery = normalizeExactTermFn(normalizedQuery);
		const exact = documents.filter(({ terms }) =>
			terms.some((term) => normalizeExactTermFn(term) === exactQuery),
		);
		const exactOrders = new Set(exact.map(({ order }) => order));
		const exactIdentity = documents.filter(
			({ identityTerms, order }) =>
				!exactOrders.has(order) &&
				identityTerms?.some((term) => normalizeExactTermFn(term) === exactQuery),
		);
		const fuzzyMatches = fuse.search(normalizedQuery);
		fuzzyMatches.sort(compareSearchResultFn);
		if (exact.length === 0 && exactIdentity.length === 0)
			return fuzzyMatches.map(({ item }) => item.value);
		for (const { order } of exactIdentity) exactOrders.add(order);
		return [
			...exact.map(({ value }) => value),
			...exactIdentity.map(({ value }) => value),
			...fuzzyMatches
				.filter(({ item }) => !exactOrders.has(item.order))
				.map(({ item }) => item.value),
		];
	};
};
