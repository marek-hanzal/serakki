import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { StudioVisualSectionSchema } from "~studio/resource-authoring/schema/StudioVisualSectionSchema";
import { StudioVisualDeleteSection } from "~studio/resource-authoring/ui/StudioVisualDeleteSection";
import { StudioVisualOverview } from "~studio/resource-authoring/ui/StudioVisualOverview";
import { StudioVisualUsage } from "~studio/resource-authoring/ui/StudioVisualUsage";

/** The routed section body of one Artwork or Image detail. */
export const StudioVisualSection = ({
	resourceUid,
	section,
	type,
}: {
	readonly resourceUid: number;
	readonly section: StudioVisualSectionSchema.Type;
	readonly type: "artwork" | "image";
}) => {
	const resource = useStudioProject().resources.find(
		(entry) => entry.uid === resourceUid && entry.type === type,
	);
	const url = useResourceUrl(resourceUid);
	const packUrl = useResourceUrl(resourceUid, "pack");
	const label = type === "artwork" ? "Artwork" : "Image";
	switch (section) {
		case "overview":
			return resource === undefined ? null : (
				<StudioVisualOverview
					dataUi={`Studio${label}Overview`}
					detailsDataUi={`Studio${label}DetailsCard`}
					previewDataUi={`Studio${label}PreviewArea`}
					resource={resource}
					url={url}
					packUrl={packUrl}
				/>
			);
		case "usage":
			return (
				<StudioVisualUsage
					resourceUid={resourceUid}
					type={type}
				/>
			);
		case "delete":
			return (
				<StudioVisualDeleteSection
					resourceUid={resourceUid}
					type={type}
				/>
			);
		default:
			return section satisfies never;
	}
};
