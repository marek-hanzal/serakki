import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectRoute } from "~/editor-entry/ui/StudioProjectRoute";
export const Route = createStudioProjectRoute("/my/studio/$projectId").lazy(async () => {
	const { createStudioProjectIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId")(
		createStudioProjectIdViewFn("/my/studio/$projectId"),
	);
});
