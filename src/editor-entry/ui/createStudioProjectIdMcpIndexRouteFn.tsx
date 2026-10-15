import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdMcpIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/mcp/"
		| "/my/studio/$projectId/mcp/"
		| "/editor-demo/studio/$projectId/mcp/",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/mcp/",
						() => "/my/studio/$projectId/mcp/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/mcp/",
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
	return Route;
};
