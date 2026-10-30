import { StudioResourceThumbnail } from "~/authoring-form/ui/StudioResourceThumbnail";

/** Raw Artwork and Image resource headers never resolve an Item Material. */
export const StudioVisualTitle = ({
	resourceUid,
	title,
}: {
	readonly resourceUid: string;
	readonly title: string;
}) => (
	<h1
		className="flex min-w-0 items-center gap-2 text-xl font-semibold"
		data-ui="StudioVisualTitle"
	>
		<StudioResourceThumbnail
			resourceUid={resourceUid}
			size="input"
		/>
		<span className="shrink-0 text-subtle">·</span>
		<span className="truncate">{title}</span>
	</h1>
);
