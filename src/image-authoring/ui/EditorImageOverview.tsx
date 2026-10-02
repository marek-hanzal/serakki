import { useResourceUrl } from "~/authoring-session/ui/ResourceUrlSession";
import { useEditorImageByUid } from "~/image-authoring/ui/useEditorImageByUid";
import { EditorVisualOverview } from "~/resource-authoring/ui/EditorVisualOverview";

export const EditorImageOverview = ({ resourceUid }: { readonly resourceUid: string }) => {
	const resource = useEditorImageByUid(resourceUid);
	const url = useResourceUrl(resourceUid);
	if (resource === undefined) return null;
	return (
		<EditorVisualOverview
			dataUi="EditorImageOverview"
			detailsDataUi="EditorImageDetailsCard"
			previewDataUi="EditorImagePreviewArea"
			resource={resource}
			url={url}
		/>
	);
};
