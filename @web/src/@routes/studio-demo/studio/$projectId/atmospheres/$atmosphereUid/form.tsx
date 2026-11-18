import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { AtmosphereSectionSearchSchema } from "~/atmosphere-authoring/schema/AtmosphereSectionSearchSchema";

export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/atmospheres/$atmosphereUid/form",
)({
	validateSearch: AtmosphereSectionSearchSchema,
}).lazy(async () => {
	const { createStudioProjectIdAtmosphereViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdAtmosphereViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/atmospheres/$atmosphereUid/form")(
		createStudioProjectIdAtmosphereViewFn(
			"/studio-demo/studio/$projectId/atmospheres/$atmosphereUid/form",
			"form",
		),
	);
});
