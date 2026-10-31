import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/my/studio/$projectId/conditions/$conditionUid/detail/delete",
)({}).lazy(async () => {
	const { createStudioProjectIdConditionsConditionUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdConditionsConditionUidDetailViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/conditions/$conditionUid/detail/delete")(
		createStudioProjectIdConditionsConditionUidDetailViewFn(
			"/my/studio/$projectId/conditions/$conditionUid",
			"delete",
		),
	);
});
