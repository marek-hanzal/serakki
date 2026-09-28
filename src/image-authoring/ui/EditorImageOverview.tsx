import { useResourceUrl } from "~/authoring-session/ui/ResourceUrlSession";
import { useEditorImageByUid } from "~/image-authoring/ui/useEditorImageByUid";
import { EditorPngOverview } from "~/resource-authoring/ui/EditorPngOverview";

export const EditorImageOverview = ({ resourceUid }: { readonly resourceUid: string }) => {
	const resource = useEditorImageByUid(resourceUid);
	const url = useResourceUrl(resourceUid);
	if (resource === undefined) return null;
	return (
		<EditorPngOverview
			dataUi="EditorImageOverview"
			detailsDataUi="EditorImageDetailsCard"
			previewDataUi="EditorImagePreviewArea"
			resource={resource}
			url={url}
		/>
	);
};
