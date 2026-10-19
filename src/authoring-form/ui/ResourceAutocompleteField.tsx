import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { useCallback, useMemo } from "react";

import { useEditorProject, useEditorProjectSearch } from "~/authoring-session/ui/useEditorProject";
import { useFieldContext } from "~/editor-control/ui/EditorFormContexts";
import { readEditorFieldErrorFn } from "~/editor-control/fn/readEditorFieldErrorFn";
import { EditorSearchCombobox } from "~/editor-control/ui/EditorSearchCombobox";
import type { EditorSearchOption } from "~/editor-control/type/EditorSearchOption";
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

interface ResourceReferenceControlProps extends ResourceAutocompleteFieldProps {
	readonly showSelectedPreview?: boolean;
	readonly value: string;
	readonly error?: string;
	readonly includeResourceFn?: (resource: ProjectResourceSchema.Type) => boolean;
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
	const project = useEditorProject();
	const search = useEditorProjectSearch();
	const searchFn = useCallback(
		(query: string) =>
			resourceType === undefined
				? []
				: search.searchResourcesFn(resourceType, query).map(({ uid }) => uid),
		[
			search,
			resourceType,
		],
	);
	const options = useMemo(
		() =>
			project.resources
				.filter(
					(resource) =>
						(resourceType === undefined || resource.type === resourceType) &&
						(includeResourceFn?.(resource) ?? true),
				)
				.map((resource) => {
					const label = resource.title;
					return {
						id: resource.uid,
						label,
						meta: resource.uid,
						terms: [
							resource.uid,
							label,
						],
					} satisfies EditorSearchOption;
				}),
		[
			project.resources,
			includeResourceFn,
			resourceType,
		],
	);
	return (
		<EditorSearchCombobox
			displaySelectedLabel={project.resources.some(
				(resource) => resource.uid === value && resource.title !== undefined,
			)}
			label={label}
			description={description}
			emptyLabel={emptyLabel}
			error={error}
			options={options}
			searchFn={resourceType === undefined ? undefined : searchFn}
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
