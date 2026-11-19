import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdMcpSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdMcpSectionIdRouteFn";
export const Route = createStudioProjectIdMcpSectionIdRouteFn(
	"/desktop/studio/$projectId/mcp/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdMcpSectionIdViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdMcpSectionIdViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/mcp/$sectionId")(
		createStudioProjectIdMcpSectionIdViewFn("/desktop/studio/$projectId/mcp/$sectionId"),
	);
});
