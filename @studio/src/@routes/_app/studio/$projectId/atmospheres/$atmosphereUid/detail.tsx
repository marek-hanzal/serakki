import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { AtmosphereSectionSearchSchema } from "~studio/atmosphere-authoring/schema/AtmosphereSectionSearchSchema";

export const Route = createFileRoute("/_app/studio/$projectId/atmospheres/$atmosphereUid/detail")({
	validateSearch: AtmosphereSectionSearchSchema,
}).lazy(async () => {
	const { createStudioProjectIdAtmosphereViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdAtmosphereViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/atmospheres/$atmosphereUid/detail")(
		createStudioProjectIdAtmosphereViewFn(
			"/_app/studio/$projectId/atmospheres/$atmosphereUid/detail",
			"detail",
		),
	);
});
