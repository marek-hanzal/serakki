import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { AtmosphereDetailSearchSchema } from "~studio/atmosphere-authoring/schema/AtmosphereDetailSearchSchema";

export const Route = createFileRoute("/_app/studio/$projectId/atmospheres/$atmosphereUid/detail")({
	validateSearch: AtmosphereDetailSearchSchema,
}).lazy(async () => {
	const { StudioAtmosphereRoute } = await import(
		"~studio/atmosphere-authoring/ui/StudioAtmosphereRoute"
	);
	return createLazyRoute("/_app/studio/$projectId/atmospheres/$atmosphereUid/detail")({
		component: () => <StudioAtmosphereRoute mode="detail" />,
	});
});
