import { useResourceReferenceController } from "~studio/authoring-form/ui/useResourceReferenceController";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import { StudioResourceThumbnail } from "~studio/authoring-form/ui/StudioResourceThumbnail";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { match } from "ts-pattern";
import type { StudioValueControlProps } from "~studio/studio-control/type/StudioValueControlProps";

interface ResourceReferenceControlProps extends useResourceReferenceController.Props {
	readonly clearLabel?: string;
	readonly description?: string;
	readonly emptyLabel: string;
	readonly field?: StudioValueControlProps["field"];
	readonly label: string;
	readonly optional?: boolean;
	readonly resourceType?: ResourceTypeSchema.Type;
	readonly showSelectedPreview?: boolean;
	readonly error?: string;
	readonly value: number;
	readonly onChangeFn: (resourceUid: number) => void;
}

/** Reuses the canonical typed Resource autocomplete outside direct form field bindings. */
export const ResourceReferenceControl = ({
	label,
	clearLabel,
	description,
	emptyLabel,
	field,
	optional = true,
	value,
	error,
	includeResourceFn,
	onChangeFn,
	showSelectedPreview = true,
	resourceType,
}: ResourceReferenceControlProps) => {
	const { options, searchFn } = useResourceReferenceController({
		resourceType,
		includeResourceFn,
	});
	return (
		<StudioSearchCombobox
			onClearFn={() => onChangeFn(0)}
			clearLabel={clearLabel}
			label={label}
			description={description}
			field={field}
			emptyLabel={emptyLabel}
			emptyDescription={match(resourceType)
				.with(
					"artwork",
					() => "Import Artwork in Visuals → Artwork, then return here to choose it.",
				)
				.with(
					"image",
					() => "Import an Image in Visuals → Images, then return here to choose it.",
				)
				.with(
					"music",
					() => "Import music in Audio → Tracks, then return here to choose a track.",
				)
				.with("sfx", () => "Import a sound in Audio → SFX, then return here to choose it.")
				.otherwise(
					() => "Import resources in Visuals or Audio, then return here to choose one.",
				)}
			error={error}
			options={options}
			searchFn={searchFn}
			required={!optional}
			value={value}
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
