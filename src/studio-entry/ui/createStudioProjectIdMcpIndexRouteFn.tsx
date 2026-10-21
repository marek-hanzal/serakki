import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdMcpIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/mcp/"
		| "/my/studio/$projectId/mcp/"
		| "/studio-demo/studio/$projectId/mcp/",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw redirect({
				from: routeId,
				to: "./$sectionId",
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
