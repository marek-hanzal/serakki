import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/conditions/$conditionUid/detail/delete",
)({}).lazy(async () => {
	const { createStudioProjectIdConditionsConditionUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdConditionsConditionUidDetailViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/conditions/$conditionUid/detail/delete")(
		createStudioProjectIdConditionsConditionUidDetailViewFn(
			"/studio-demo/studio/$projectId/conditions/$conditionUid",
			"delete",
		),
	);
});
