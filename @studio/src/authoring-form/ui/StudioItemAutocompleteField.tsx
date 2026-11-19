import { StudioFormContexts } from "~studio/studio-control/ui/StudioFormContexts";
import { readStudioFieldErrorFn } from "~studio/studio-control/fn/readStudioFieldErrorFn";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import { StudioItemSearchThumbnail } from "~studio/authoring-form/ui/StudioItemSearchThumbnail";
import { useStudioItemSearchOptions } from "~studio/authoring-form/ui/useStudioItemSearchOptions";
import type { ReactNode } from "react";

interface StudioItemAutocompleteFieldProps {
	readonly description?: ReactNode;
	readonly label: string;
}

/** Picks one item known by the active compiled Studio project. */
export const StudioItemAutocompleteField = ({
	description,
	label,
}: StudioItemAutocompleteFieldProps) => {
	const field = StudioFormContexts.useFieldContext<number>();
	const error = readStudioFieldErrorFn(field.state.meta.errors);
	const { items, options, searchFn } = useStudioItemSearchOptions();
	return (
		<StudioSearchCombobox
			onClearFn={() => field.handleChange(0)}
			displaySelectedLabel
			label={label}
			description={description}
			emptyLabel="No items match this search."
			emptyDescription="Create an Item in Game → Items, then return here to choose it."
			error={error}
			options={options}
			searchFn={searchFn}
			required
			value={field.state.value}
			onBlurFn={field.handleBlur}
			onChangeFn={field.handleChange}
			renderPreviewFn={(option) => <StudioItemSearchThumbnail item={items.get(option.id)} />}
			renderSelectedPreviewFn={(option) => (
				<StudioItemSearchThumbnail
					item={option === undefined ? undefined : items.get(option.id)}
					selected
				/>
			)}
		/>
	);
};
