import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { EditorFormContexts } from "~/editor-control/ui/EditorFormContexts";
import { readEditorFieldErrorFn } from "~/editor-control/fn/readEditorFieldErrorFn";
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
	const field = EditorFormContexts.useFieldContext<string>();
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
