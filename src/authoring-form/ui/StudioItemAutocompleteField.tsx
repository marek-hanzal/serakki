import { useTranslator } from "~/translation/ui/useTranslator";
import { StudioFormContexts } from "~/studio-control/ui/StudioFormContexts";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { StudioItemSearchThumbnail } from "~/authoring-form/ui/StudioItemSearchThumbnail";
import { useStudioItemSearchOptions } from "~/authoring-form/ui/useStudioItemSearchOptions";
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
	const translator = useTranslator();
	const field = StudioFormContexts.useFieldContext<string>();
	const error = readStudioFieldErrorFn(field.state.meta.errors);
	const { items, options, searchFn } = useStudioItemSearchOptions();
	return (
		<StudioSearchCombobox
			displaySelectedLabel
			label={label}
			description={description}
			emptyLabel={translator.textFn("No items match this search.")}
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
