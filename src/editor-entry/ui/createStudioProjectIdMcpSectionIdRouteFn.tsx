import { createFileRoute, redirect } from "@tanstack/react-router";
import { EditorMcpSections } from "~/authoring-mcp/ui/EditorMcpSections";

export const createStudioProjectIdMcpSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/mcp/$sectionId"
		| "/my/studio/$projectId/mcp/$sectionId"
		| "/editor-demo/studio/$projectId/mcp/$sectionId",
) => {
	return createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			if (EditorMcpSections.some((section) => section.id === params.sectionId)) return;
			throw redirect({
				to: routeId,
				params: {
					...params,
					sectionId: "server",
				},
				replace: true,
			});
		},
	});
};
