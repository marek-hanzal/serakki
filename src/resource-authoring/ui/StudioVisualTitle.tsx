import { StudioResourceThumbnail } from "~/authoring-form/ui/StudioResourceThumbnail";
import { StudioSectionTitle } from "~/authoring-shell/ui/StudioSectionTitle";

/** Raw Artwork and Image resource headers never resolve an Item Material. */
export const StudioVisualTitle = ({
	resourceUid,
	section,
	title,
}: {
	readonly resourceUid: string;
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
