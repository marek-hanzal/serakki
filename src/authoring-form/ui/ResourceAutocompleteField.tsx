import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { StudioFormContexts } from "~/studio-control/ui/StudioFormContexts";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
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
	const field = StudioFormContexts.useFieldContext<string>();
	const error = readStudioFieldErrorFn(field.state.meta.errors);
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
