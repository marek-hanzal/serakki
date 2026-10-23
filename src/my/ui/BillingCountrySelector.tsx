import { useBillingCountrySearch } from "./useBillingCountrySearch";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";

const renderPreviewFn = () => null;

interface BillingCountrySelectorProps extends useBillingCountrySearch.Props {
	readonly value: string;
	readonly disabled: boolean;
	readonly onChangeFn: (country: string) => void;
}

/** Studio's floating picker presents the current billing-country search projection. */
export const BillingCountrySelector = ({
	countries,
	value,
	disabled,
	onChangeFn,
}: BillingCountrySelectorProps) => {
	const { options, searchFn } = useBillingCountrySearch({
		countries,
	});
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
