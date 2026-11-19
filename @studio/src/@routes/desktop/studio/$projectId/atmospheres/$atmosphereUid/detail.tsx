import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { AtmosphereSectionSearchSchema } from "~studio/atmosphere-authoring/schema/AtmosphereSectionSearchSchema";

export const Route = createFileRoute(
	"/desktop/studio/$projectId/atmospheres/$atmosphereUid/detail",
)({
	validateSearch: AtmosphereSectionSearchSchema,
}).lazy(async () => {
	const { createStudioProjectIdAtmosphereViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdAtmosphereViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/atmospheres/$atmosphereUid/detail")(
		createStudioProjectIdAtmosphereViewFn(
			"/desktop/studio/$projectId/atmospheres/$atmosphereUid/detail",
			"detail",
		),
	);
});
