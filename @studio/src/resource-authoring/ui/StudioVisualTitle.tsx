import { StudioResourceThumbnail } from "~studio/authoring-form/ui/StudioResourceThumbnail";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";

/** Raw Artwork and Image resource headers never resolve an Item Material. */
export const StudioVisualTitle = ({
	resourceUid,
	section,
	title,
}: {
	readonly resourceUid: number;
	readonly section: "Artwork" | "Image";
	readonly title: string;
}) => (
	<StudioSectionTitle
		section={section}
		name={title}
		dataUi="StudioVisualTitle"
		leading={
			<StudioResourceThumbnail
				resourceUid={resourceUid}
				size="input"
			/>
		}
	/>
);
