import { createLazyRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { createStudioProjectRoute } from "~/editor-entry/route/createStudioProjectRoute";
export const Route = createStudioProjectRoute("/my/studio/$projectId", (context) =>
	Effect.flatMap(context.cloudActivationFx, ({ cloudPreferencesFx }) => cloudPreferencesFx),
).lazy(async () => {
	const { createStudioProjectIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId")(
		createStudioProjectIdViewFn("/my/studio/$projectId"),
	);
});
