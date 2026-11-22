import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioVisualOverview } from "~studio/resource-authoring/ui/StudioVisualOverview";

/** The Overview tab of one canonical Artwork or Image with its original and pack bodies. */
export const StudioVisualOverviewSection = ({
	resourceUid,
	type,
}: {
	readonly resourceUid: number;
	readonly type: "artwork" | "image";
}) => {
	const resource = useStudioProject().resources.find(
		(entry) => entry.uid === resourceUid && entry.type === type,
	);
	const url = useResourceUrl(resourceUid);
	const packUrl = useResourceUrl(resourceUid, "pack");
	if (resource === undefined) return null;
	const label = type === "artwork" ? "Artwork" : "Image";
	return (
		<StudioVisualOverview
			dataUi={`Studio${label}Overview`}
			detailsDataUi={`Studio${label}DetailsCard`}
			previewDataUi={`Studio${label}PreviewArea`}
			resource={resource}
			url={url}
			packUrl={packUrl}
		/>
	);
};
