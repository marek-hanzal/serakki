import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/conditions/$conditionUid/detail/")(
	{},
).lazy(async () => {
	const { createStudioProjectIdConditionsConditionUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdConditionsConditionUidDetailViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/conditions/$conditionUid/detail/")(
		createStudioProjectIdConditionsConditionUidDetailViewFn(
			"/my/studio/$projectId/conditions/$conditionUid",
			"detail",
		),
	);
});
