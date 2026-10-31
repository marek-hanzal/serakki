import { useResourceReferenceController } from "~/authoring-form/ui/useResourceReferenceController";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { StudioResourceThumbnail } from "~/authoring-form/ui/StudioResourceThumbnail";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

interface ResourceReferenceControlProps extends useResourceReferenceController.Props {
	readonly clearLabel?: string;
	readonly description?: string;
	readonly emptyLabel: string;
	readonly label: string;
	readonly optional?: boolean;
	readonly resourceType?: ResourceTypeSchema.Type;
	readonly showSelectedPreview?: boolean;
	readonly error?: string;
	readonly onBlurFn?: () => void;
	readonly onChangeFn: (resourceUid: string) => void;
}

/** Reuses the canonical typed Resource autocomplete outside direct form field bindings. */
export const ResourceReferenceControl = ({
	label,
	clearLabel,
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
		<StudioSearchCombobox
			clearLabel={clearLabel}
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
				<StudioResourceThumbnail
					resourceUid={option.id}
					size="xl"
				/>
			)}
			renderSelectedPreviewFn={
				showSelectedPreview
					? (option) => (
							<StudioResourceThumbnail
								resourceUid={option?.id}
								size="input"
							/>
						)
					: undefined
			}
		/>
	);
};
