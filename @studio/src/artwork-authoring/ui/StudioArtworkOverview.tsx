import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import { useStudioArtworkByUid } from "~studio/artwork-authoring/ui/useStudioArtworkByUid";
import { StudioVisualOverview } from "~studio/resource-authoring/ui/StudioVisualOverview";

export const StudioArtworkOverview = ({ resourceUid }: { readonly resourceUid: number }) => {
	const resource = useStudioArtworkByUid(resourceUid);
	const url = useResourceUrl(resourceUid);
	const packUrl = useResourceUrl(resourceUid, "pack");
	if (resource === undefined) return null;
	return (
		<StudioVisualOverview
			dataUi="StudioArtworkOverview"
			detailsDataUi="StudioArtworkDetailsCard"
			previewDataUi="StudioArtworkPreviewArea"
			resource={resource}
			url={url}
			packUrl={packUrl}
		/>
	);
};
