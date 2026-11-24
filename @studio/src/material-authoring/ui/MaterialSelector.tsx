import { useMemo } from "react";
import { StudioResourceThumbnail } from "~studio/authoring-form/ui/StudioResourceThumbnail";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import type { StudioValueControlProps } from "~studio/studio-control/type/StudioValueControlProps";

/** Selects material identities while previews resolve their base Artwork. */
export const MaterialSelector = ({
	label,
	description,
	value,
	error,
	field,
	optional = false,
	onChangeFn,
}: {
	readonly label: string;
	readonly description?: string;
	readonly value: number;
	readonly error?: string;
	readonly field?: StudioValueControlProps["field"];
	readonly optional?: boolean;
	readonly onChangeFn: (materialUid: number) => void;
}) => {
	const { config } = useStudioProject();
	const materialsById = useMemo(
		() =>
			new Map(
				config.materials.map((material) => [
					material.uid,
					material,
				]),
			),
		[
			config.materials,
		],
	);
	const options = useMemo(
		() =>
			config.materials.map((material) => ({
				id: material.uid,
				label: material.title,
				terms: [
					material.uid,
					material.title,
				],
			})),
		[
			config.materials,
		],
	);
	return (
		<StudioSearchCombobox
			onClearFn={() => onChangeFn(0)}
			label={label}
			clearLabel="Clear"
			description={description}
			field={field}
			emptyLabel="No materials found"
			emptyDescription="Create a Material in Visuals → Materials, then return here to choose it."
			placeholder="Select a material"
			error={error}
			required={!optional}
			value={value}
			onChangeFn={onChangeFn}
			options={options}
			renderPreviewFn={(option) => (
				<StudioResourceThumbnail
					resourceUid={materialsById.get(option.id)?.artworkUid}
					size="xl"
				/>
			)}
			renderSelectedPreviewFn={(option) => (
				<StudioResourceThumbnail
					resourceUid={
						option === undefined ? undefined : materialsById.get(option.id)?.artworkUid
					}
					size="input"
				/>
			)}
		/>
	);
};
