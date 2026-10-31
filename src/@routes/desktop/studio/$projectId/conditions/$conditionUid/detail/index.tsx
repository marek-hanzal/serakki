import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/conditions/$conditionUid/detail/")(
	{},
).lazy(async () => {
	const { createStudioProjectIdConditionsConditionUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdConditionsConditionUidDetailViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/conditions/$conditionUid/detail/")(
		createStudioProjectIdConditionsConditionUidDetailViewFn(
			"/desktop/studio/$projectId/conditions/$conditionUid",
			"detail",
		),
	);
});
