import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdMcpSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdMcpSectionIdRouteFn";
export const Route = createStudioProjectIdMcpSectionIdRouteFn(
	"/studio-demo/studio/$projectId/mcp/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdMcpSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdMcpSectionIdViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/mcp/$sectionId")(
		createStudioProjectIdMcpSectionIdViewFn("/studio-demo/studio/$projectId/mcp/$sectionId"),
	);
});
