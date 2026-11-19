import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { AtmosphereSectionSearchSchema } from "~studio/atmosphere-authoring/schema/AtmosphereSectionSearchSchema";

export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/atmospheres/$atmosphereUid/detail",
)({
	validateSearch: AtmosphereSectionSearchSchema,
}).lazy(async () => {
	const { createStudioProjectIdAtmosphereViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdAtmosphereViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/atmospheres/$atmosphereUid/detail")(
		createStudioProjectIdAtmosphereViewFn(
			"/studio-demo/studio/$projectId/atmospheres/$atmosphereUid/detail",
			"detail",
		),
	);
});
