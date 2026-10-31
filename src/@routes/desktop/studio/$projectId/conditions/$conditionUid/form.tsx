import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/conditions/$conditionUid/form")(
	{},
).lazy(async () => {
	const { createStudioProjectIdConditionsConditionUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdConditionsConditionUidFormViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/conditions/$conditionUid/form")(
		createStudioProjectIdConditionsConditionUidFormViewFn(
			"/desktop/studio/$projectId/conditions/$conditionUid",
		),
	);
});
