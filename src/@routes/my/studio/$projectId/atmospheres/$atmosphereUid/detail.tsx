import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { AtmosphereSectionSearchSchema } from "~/atmosphere-authoring/schema/AtmosphereSectionSearchSchema";

export const Route = createFileRoute("/my/studio/$projectId/atmospheres/$atmosphereUid/detail")({
	validateSearch: AtmosphereSectionSearchSchema,
}).lazy(async () => {
	const { createStudioProjectIdAtmosphereViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdAtmosphereViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/atmospheres/$atmosphereUid/detail")(
		createStudioProjectIdAtmosphereViewFn(
			"/my/studio/$projectId/atmospheres/$atmosphereUid/detail",
			"detail",
		),
	);
});
