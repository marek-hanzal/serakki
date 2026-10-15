import { match } from "ts-pattern";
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
				to: match(routeId)
					.with(
						"/my/studio/$projectId/mcp/$sectionId",
						() => "/my/studio/$projectId/mcp/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/mcp/$sectionId",
						() => "/editor-demo/studio/$projectId/mcp/$sectionId" as const,
					)
					.otherwise(() => "/desktop/studio/$projectId/mcp/$sectionId" as const),
				params: {
					...params,
					sectionId: "server",
				},
				replace: true,
			});
		},
	});
};
