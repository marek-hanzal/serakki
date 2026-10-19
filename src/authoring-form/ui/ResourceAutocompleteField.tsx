import { useResourceReferenceController } from "~/authoring-form/ui/useResourceReferenceController";
import { useFieldContext } from "~/editor-control/ui/EditorFormContexts";
import { readEditorFieldErrorFn } from "~/editor-control/fn/readEditorFieldErrorFn";
import { EditorSearchCombobox } from "~/editor-control/ui/EditorSearchCombobox";
import { EditorResourceThumbnail } from "~/authoring-form/ui/EditorResourceThumbnail";

import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

interface ResourceAutocompleteFieldProps {
	readonly description?: string;
	readonly emptyLabel: string;
	readonly label: string;
	readonly optional?: boolean;
	readonly resourceType?: ResourceTypeSchema.Type;
}

/** Picks one resource of the caller's explicit semantic type. */
export const ResourceAutocompleteField = ({
	description,
	emptyLabel,
	label,
	optional = false,
	resourceType,
}: ResourceAutocompleteFieldProps) => {
	const field = useFieldContext<string>();
	const error = readEditorFieldErrorFn(field.state.meta.errors);
	return (
		<ResourceReferenceControl
			label={label}
			description={description}
			emptyLabel={emptyLabel}
			error={error}
			optional={optional}
			value={field.state.value}
			onBlurFn={field.handleBlur}
			onChangeFn={field.handleChange}
			resourceType={resourceType}
		/>
	);
};

interface ResourceReferenceControlProps
	extends ResourceAutocompleteFieldProps,
		useResourceReferenceController.Props {
	readonly showSelectedPreview?: boolean;
	readonly error?: string;
	readonly onBlurFn?: () => void;
	readonly onChangeFn: (resourceUid: string) => void;
}

/** Reuses the canonical typed Resource autocomplete outside direct form field bindings. */
export const ResourceReferenceControl = ({
	label,
	description,
	emptyLabel,
	optional = true,
	value,
	error,
	includeResourceFn,
	onBlurFn,
	onChangeFn,
	showSelectedPreview = true,
	resourceType,
}: ResourceReferenceControlProps) => {
	const { options, searchFn, displaySelectedLabel } = useResourceReferenceController({
		value,
		resourceType,
		includeResourceFn,
	});
	return (
		<EditorSearchCombobox
			displaySelectedLabel={displaySelectedLabel}
			label={label}
			description={description}
			emptyLabel={emptyLabel}
			error={error}
			options={options}
			searchFn={searchFn}
			required={!optional}
			value={value}
			onBlurFn={onBlurFn}
			onChangeFn={onChangeFn}
			renderPreviewFn={(option) => (
				<EditorResourceThumbnail
					resourceUid={option.id}
					size="xl"
				/>
			)}
			renderSelectedPreviewFn={
				showSelectedPreview
					? (option) => (
							<EditorResourceThumbnail
								resourceUid={option?.id}
								size="input"
							/>
						)
					: undefined
			}
		/>
	);
};
