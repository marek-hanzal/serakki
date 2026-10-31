import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/desktop/studio/$projectId/conditions/$conditionUid/detail/delete",
)({}).lazy(async () => {
	const { createStudioProjectIdConditionsConditionUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdConditionsConditionUidDetailViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/conditions/$conditionUid/detail/delete")(
		createStudioProjectIdConditionsConditionUidDetailViewFn(
			"/desktop/studio/$projectId/conditions/$conditionUid",
			"delete",
		),
	);
});
