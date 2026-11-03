import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { StudioResourceThumbnail } from "~/authoring-form/ui/StudioResourceThumbnail";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";

/** Selects material identities while previews resolve their base Artwork. */
export const MaterialSelector = ({
	label,
	description,
	value,
	error,
	optional = false,
	onBlurFn,
	onChangeFn,
}: {
	readonly label: string;
	readonly description?: string;
	readonly value: string;
	readonly error?: string;
	readonly optional?: boolean;
	readonly onBlurFn?: () => void;
	readonly onChangeFn: (materialUid: string) => void;
}) => {
	const { config } = useStudioProject();
	return (
		<StudioSearchCombobox
			label={label}
			clearLabel="Clear"
			description={description}
			displaySelectedLabel
			emptyLabel="No materials found"
			emptyDescription="Create a Material in Visuals → Materials, then return here to choose it."
			placeholder="Select a material"
			error={error}
			required={!optional}
			value={value}
			onBlurFn={onBlurFn}
			onChangeFn={onChangeFn}
			options={config.materials.map((material) => ({
				id: material.uid,
				label: material.title,
				terms: [
					material.uid,
					material.title,
				],
			}))}
			renderPreviewFn={(option) => (
				<StudioResourceThumbnail
					resourceUid={
						readArtworkMaterialFn({
							materials: config.materials,
							uid: option.id,
						})?.artworkUid
					}
					size="xl"
				/>
			)}
			renderSelectedPreviewFn={(option) => (
				<StudioResourceThumbnail
					resourceUid={
						option === undefined
							? undefined
							: readArtworkMaterialFn({
									materials: config.materials,
									uid: option.id,
								})?.artworkUid
					}
					size="input"
				/>
			)}
		/>
	);
};
