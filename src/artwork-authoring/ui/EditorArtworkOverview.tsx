import { useResourceUrl } from "~/authoring-session/ui/ResourceUrlSession";
import { useEditorArtworkByUid } from "~/artwork-authoring/ui/useEditorArtworkByUid";
import { EditorVisualOverview } from "~/resource-authoring/ui/EditorVisualOverview";

export const EditorArtworkOverview = ({ resourceUid }: { readonly resourceUid: string }) => {
	const resource = useEditorArtworkByUid(resourceUid);
	const url = useResourceUrl(resourceUid);
	if (resource === undefined) return null;
	return (
		<EditorVisualOverview
			dataUi="EditorArtworkOverview"
			detailsDataUi="EditorArtworkDetailsCard"
			previewDataUi="EditorArtworkPreviewArea"
			resource={resource}
			url={url}
		/>
	);
};
