import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/conditions/$conditionUid/form")(
	{},
).lazy(async () => {
	const { createStudioProjectIdConditionsConditionUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdConditionsConditionUidFormViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/conditions/$conditionUid/form")(
		createStudioProjectIdConditionsConditionUidFormViewFn(
			"/my/studio/$projectId/conditions/$conditionUid",
		),
	);
});
