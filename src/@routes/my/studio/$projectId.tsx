import { createLazyRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { createStudioProjectRoute } from "~/studio-entry/route/createStudioProjectRoute";
export const Route = createStudioProjectRoute("/my/studio/$projectId", (context) =>
	Effect.flatMap(context.cloudActivationFx, ({ cloudPreferencesFx }) => cloudPreferencesFx),
).lazy(async () => {
	const { createStudioProjectIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId")(
		createStudioProjectIdViewFn("/my/studio/$projectId"),
	);
});
