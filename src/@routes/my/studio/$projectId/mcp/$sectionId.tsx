import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdMcpSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdMcpSectionIdRouteFn";
export const Route = createStudioProjectIdMcpSectionIdRouteFn(
	"/my/studio/$projectId/mcp/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdMcpSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdMcpSectionIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/mcp/$sectionId")(
		createStudioProjectIdMcpSectionIdViewFn("/my/studio/$projectId/mcp/$sectionId"),
	);
});
