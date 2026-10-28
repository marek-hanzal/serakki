import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/atmospheres/$atmosphereUid/detail",
)({}).lazy(async () => {
	const { createStudioProjectIdAtmospheresAtmosphereUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdAtmospheresAtmosphereUidDetailViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/atmospheres/$atmosphereUid/detail")(
		createStudioProjectIdAtmospheresAtmosphereUidDetailViewFn(
			"/studio-demo/studio/$projectId/atmospheres/$atmosphereUid",
		),
	);
});
