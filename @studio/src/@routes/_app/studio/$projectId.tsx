import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectRoute } from "~studio/studio-entry/route/createStudioProjectRoute";
export const Route = createStudioProjectRoute("/_app/studio/$projectId").lazy(async () => {
	const { createStudioProjectIdViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId")(
		createStudioProjectIdViewFn("/_app/studio/$projectId"),
	);
});
