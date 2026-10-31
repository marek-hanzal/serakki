import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/influences/$influenceUid/form",
)({}).lazy(async () => {
	const { createStudioProjectIdInfluencesInfluenceUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdInfluencesInfluenceUidFormViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/influences/$influenceUid/form")(
		createStudioProjectIdInfluencesInfluenceUidFormViewFn(
			"/studio-demo/studio/$projectId/influences/$influenceUid",
		),
	);
});
