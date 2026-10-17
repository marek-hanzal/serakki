import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { EditorMcp } from "~/authoring-mcp/ui/EditorMcp";
import { EditorMcpSections } from "~/authoring-mcp/ui/EditorMcpSections";

export const createStudioProjectIdMcpSectionIdViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/mcp/$sectionId"
			| "/my/studio/$projectId/mcp/$sectionId"
			| "/editor-demo/studio/$projectId/mcp/$sectionId",
	) => {
		return {
			component: () => {
				const { sectionId } = getRouteApi(routeId).useParams();
				return (
					<EditorMcp
						section={
							EditorMcpSections.find((section) => section.id === sectionId)?.id ??
							"server"
						}
					/>
				);
			},
		};
	},
);
