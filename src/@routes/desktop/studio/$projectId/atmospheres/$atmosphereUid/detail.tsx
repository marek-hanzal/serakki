import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/desktop/studio/$projectId/atmospheres/$atmosphereUid/detail",
)({}).lazy(async () => {
	const { createStudioProjectIdAtmospheresAtmosphereUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdAtmospheresAtmosphereUidDetailViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/atmospheres/$atmosphereUid/detail")(
		createStudioProjectIdAtmospheresAtmosphereUidDetailViewFn(
			"/desktop/studio/$projectId/atmospheres/$atmosphereUid",
		),
	);
});
