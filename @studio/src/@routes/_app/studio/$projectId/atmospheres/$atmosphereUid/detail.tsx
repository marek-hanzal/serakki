import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { AtmosphereSectionSearchSchema } from "~studio/atmosphere-authoring/schema/AtmosphereSectionSearchSchema";

export const Route = createFileRoute("/_app/studio/$projectId/atmospheres/$atmosphereUid/detail")({
	validateSearch: AtmosphereSectionSearchSchema,
}).lazy(async () => {
	const { StudioAtmosphereRoute } = await import(
		"~studio/atmosphere-authoring/ui/StudioAtmosphereRoute"
	);
	return createLazyRoute("/_app/studio/$projectId/atmospheres/$atmosphereUid/detail")({
		component: () => <StudioAtmosphereRoute mode="detail" />,
	});
});
