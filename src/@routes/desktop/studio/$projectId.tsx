import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectRoute } from "~/editor-entry/route/createStudioProjectRoute";
export const Route = createStudioProjectRoute("/desktop/studio/$projectId").lazy(async () => {
	const { createStudioProjectIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId")(
		createStudioProjectIdViewFn("/desktop/studio/$projectId"),
	);
});
