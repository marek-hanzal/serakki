import { useTranslator } from "~/translation/ui/useTranslator";
import { EditorFormContexts } from "~/editor-control/ui/EditorFormContexts";
import { readEditorFieldErrorFn } from "~/editor-control/fn/readEditorFieldErrorFn";
import { EditorSearchCombobox } from "~/editor-control/ui/EditorSearchCombobox";
import { EditorItemSearchThumbnail } from "~/authoring-form/ui/EditorItemSearchThumbnail";
import { useEditorItemSearchOptions } from "~/authoring-form/ui/useEditorItemSearchOptions";
import type { ReactNode } from "react";

interface EditorItemAutocompleteFieldProps {
	readonly description?: ReactNode;
	readonly label: string;
}

/** Picks one item known by the active compiled editor project. */
export const EditorItemAutocompleteField = ({
	description,
	label,
}: EditorItemAutocompleteFieldProps) => {
	const translator = useTranslator();
	const field = EditorFormContexts.useFieldContext<string>();
	const error = readEditorFieldErrorFn(field.state.meta.errors);
	const { items, options, searchFn } = useEditorItemSearchOptions();
	return (
		<EditorSearchCombobox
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
			renderPreviewFn={(option) => <EditorItemSearchThumbnail item={items.get(option.id)} />}
			renderSelectedPreviewFn={(option) => (
				<EditorItemSearchThumbnail
					item={option === undefined ? undefined : items.get(option.id)}
					selected
				/>
			)}
		/>
	);
};
