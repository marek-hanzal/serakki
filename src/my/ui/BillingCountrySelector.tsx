import { useEffect, useMemo, useState } from "react";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";

const renderPreviewFn = () => null;

/** Reuses Studio's floating picker; Intl supplies names and Fuse ranks multilingual name tokens. */
export const BillingCountrySelector = ({
	countries,
	value,
	disabled,
	onChangeFn,
}: {
	readonly countries: readonly string[];
	readonly value: string;
	readonly disabled: boolean;
	readonly onChangeFn: (country: string) => void;
}) => {
	const [locales, setLocalesFn] = useState<readonly string[]>([
		"en",
		"cs",
	]);
	useEffect(() => {
		setLocalesFn([
			...new Set([
				"en",
				"cs",
				...navigator.languages,
			]),
		]);
	}, []);
	const options = useMemo(() => {
		const labels = new Intl.DisplayNames("en", {
			type: "region",
		});
		const names = locales.flatMap((locale) =>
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
		locales,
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
	return (
		<div
			data-ui="BillingCountrySelector"
			className="grid gap-2"
		>
			<StudioSearchCombobox
				label="Billing country"
				placeholder="Search by country name or code…"
				emptyLabel="No matching supported billing countries."
				options={options}
				value={value}
				disabled={disabled}
				displaySelectedLabel
				optionContentLayout="inline"
				onChangeFn={onChangeFn}
				onInputChangeFn={() => onChangeFn("")}
				searchFn={searchFn}
				renderPreviewFn={renderPreviewFn}
			/>
			<p className="text-xs leading-relaxed text-subtle">
				Purchases are available only in the listed billing countries. We’ll prefill your
				selection in Stripe; use your correct billing address there.
			</p>
		</div>
	);
};
