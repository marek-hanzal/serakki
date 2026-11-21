import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { AtmosphereSectionSearchSchema } from "~studio/atmosphere-authoring/schema/AtmosphereSectionSearchSchema";

export const Route = createFileRoute("/_app/studio/$projectId/atmospheres/$atmosphereUid/detail")({
	validateSearch: AtmosphereSectionSearchSchema,
}).lazy(async () => {
	const { StudioProjectIdAtmosphereView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdAtmosphereView"
	);
	return createLazyRoute("/_app/studio/$projectId/atmospheres/$atmosphereUid/detail")({
		component: () => <StudioProjectIdAtmosphereView mode="detail" />,
	});
});
