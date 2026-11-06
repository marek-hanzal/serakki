import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { AtmosphereSectionSearchSchema } from "~/atmosphere-authoring/schema/AtmosphereSectionSearchSchema";

export const Route = createFileRoute("/my/studio/$projectId/atmospheres/$atmosphereUid/form")({
	validateSearch: AtmosphereSectionSearchSchema,
}).lazy(async () => {
	const { createStudioProjectIdAtmosphereViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdAtmosphereViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/atmospheres/$atmosphereUid/form")(
		createStudioProjectIdAtmosphereViewFn(
			"/my/studio/$projectId/atmospheres/$atmosphereUid/form",
			"form",
		),
	);
});
