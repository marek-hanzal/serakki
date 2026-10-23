import { useMemo, useSyncExternalStore } from "react";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import type { StudioSearchOption } from "~/studio-control/type/StudioSearchOption";

export namespace useBillingCountrySearch {
	export interface Props {
		readonly countries: readonly string[];
	}
	export interface Output {
		readonly options: readonly StudioSearchOption[];
		readonly searchFn: (query: string) => readonly string[];
	}
}

const subscribeFn = (notifyFn: () => void) => {
	window.addEventListener("languagechange", notifyFn);
	return () => window.removeEventListener("languagechange", notifyFn);
};

/** Native languages own the search vocabulary; the checkout and combobox retain their own drafts. */
export const useBillingCountrySearch = ({
	countries,
}: useBillingCountrySearch.Props): useBillingCountrySearch.Output => {
	const languages = useSyncExternalStore(
		subscribeFn,
		// Browsers may return a new languages array; a primitive keeps the snapshot stable.
		() => navigator.languages.join(","),
		() => "",
	);
	const options = useMemo(() => {
		const locales = new Set([
			"en",
			"cs",
			...languages.split(",").filter((locale) => locale !== ""),
		]);
		const labels = new Intl.DisplayNames("en", {
			type: "region",
		});
		const names = [
			...locales,
		].flatMap((locale) =>
			(
				[
					"long",
					"short",
					"narrow",
				] as const
			).map(
				(style) =>
					new Intl.DisplayNames(locale, {
						type: "region",
						style,
					}),
			),
		);
		const collator = new Intl.Collator("en");
		return countries
			.map((code) => ({
				id: code,
				label: labels.of(code) ?? code,
				meta: code,
				terms: [
					...new Set(names.map((name) => name.of(code) ?? code)),
				],
				identityTerms: [
					code,
				],
			}))
			.sort((left, right) => collator.compare(left.label, right.label));
	}, [
		countries,
		languages,
	]);
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: options.map(({ id, terms, identityTerms }) => ({
					value: id,
					terms,
					identityTerms,
				})),
				// Political suffixes need not match a short Intl name: “Česká republika” still finds Česko.
				options: {
					tokenMatch: "any",
					ignoreDiacritics: true,
				},
			}),
		[
			options,
		],
	);
	return {
		options,
		searchFn,
	};
};
