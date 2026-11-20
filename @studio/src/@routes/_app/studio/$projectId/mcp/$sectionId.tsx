import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdMcpSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdMcpSectionIdRouteFn";
export const Route = createStudioProjectIdMcpSectionIdRouteFn(
	"/_app/studio/$projectId/mcp/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdMcpSectionIdViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdMcpSectionIdViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/mcp/$sectionId")(
		createStudioProjectIdMcpSectionIdViewFn("/_app/studio/$projectId/mcp/$sectionId"),
	);
});
