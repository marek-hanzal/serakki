import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/atmospheres/$atmosphereUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdAtmospheresAtmosphereUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdAtmospheresAtmosphereUidDetailViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/atmospheres/$atmosphereUid/detail")(
		createStudioProjectIdAtmospheresAtmosphereUidDetailViewFn(
			"/my/studio/$projectId/atmospheres/$atmosphereUid",
		),
	);
});
