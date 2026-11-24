import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { AtmosphereFormSearchSchema } from "~studio/atmosphere-authoring/schema/AtmosphereFormSearchSchema";

export const Route = createFileRoute("/_app/studio/$projectId/atmospheres/$atmosphereUid/form")({
	validateSearch: AtmosphereFormSearchSchema,
}).lazy(async () => {
	const { StudioAtmosphereRoute } = await import(
		"~studio/atmosphere-authoring/ui/StudioAtmosphereRoute"
	);
	return createLazyRoute("/_app/studio/$projectId/atmospheres/$atmosphereUid/form")({
		component: () => <StudioAtmosphereRoute mode="form" />,
	});
});
