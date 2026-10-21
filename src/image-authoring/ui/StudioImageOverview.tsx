import { useResourceUrl } from "~/authoring-session/ui/useResourceUrl";
import { useStudioImageByUid } from "~/image-authoring/ui/useStudioImageByUid";
import { StudioVisualOverview } from "~/resource-authoring/ui/StudioVisualOverview";

export const StudioImageOverview = ({ resourceUid }: { readonly resourceUid: string }) => {
	const resource = useStudioImageByUid(resourceUid);
	const url = useResourceUrl(resourceUid);
	if (resource === undefined) return null;
	return (
		<StudioVisualOverview
			dataUi="StudioImageOverview"
			detailsDataUi="StudioImageDetailsCard"
			previewDataUi="StudioImagePreviewArea"
			resource={resource}
			url={url}
		/>
	);
};
