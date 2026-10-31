import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/conditions/$conditionUid/form",
)({}).lazy(async () => {
	const { createStudioProjectIdConditionsConditionUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdConditionsConditionUidFormViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/conditions/$conditionUid/form")(
		createStudioProjectIdConditionsConditionUidFormViewFn(
			"/studio-demo/studio/$projectId/conditions/$conditionUid",
		),
	);
});
