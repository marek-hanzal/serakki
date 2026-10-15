import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdMcpSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdMcpSectionIdRouteFn";
export const Route = createStudioProjectIdMcpSectionIdRouteFn(
	"/editor-demo/studio/$projectId/mcp/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdMcpSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdMcpSectionIdViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/mcp/$sectionId")(
		createStudioProjectIdMcpSectionIdViewFn("/editor-demo/studio/$projectId/mcp/$sectionId"),
	);
});
