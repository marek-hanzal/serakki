import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectRoute } from "~/studio-entry/route/createStudioProjectRoute";
export const Route = createStudioProjectRoute("/studio-demo/studio/$projectId").lazy(async () => {
	const { createStudioProjectIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId")(
		createStudioProjectIdViewFn("/studio-demo/studio/$projectId"),
	);
});
