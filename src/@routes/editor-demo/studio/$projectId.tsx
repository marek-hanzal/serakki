import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectRoute } from "~/editor-entry/ui/StudioProjectRoute";
export const Route = createStudioProjectRoute("/editor-demo/studio/$projectId").lazy(async () => {
	const { createStudioProjectIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId")(
		createStudioProjectIdViewFn("/editor-demo/studio/$projectId"),
	);
});
