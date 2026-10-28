import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioAtmosphereForm } from "~/atmosphere-authoring/ui/StudioAtmosphereForm";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";

export const createStudioProjectIdAtmospheresAtmosphereUidDetailViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/atmospheres/$atmosphereUid"
			| "/my/studio/$projectId/atmospheres/$atmosphereUid"
			| "/studio-demo/studio/$projectId/atmospheres/$atmosphereUid",
	) => ({
		component: () => {
			const { atmosphereUid } = getRouteApi(routeId).useParams();
			const project = useStudioProject();
			const studioEntry = useStudioEntry();
			const atmosphere = project.config.atmospheres.find(({ uid }) => uid === atmosphereUid);
			const seed = useStudioRetainedSource(
				JSON.stringify([
					project.projectId,
					"atmosphere",
					atmosphereUid,
				]),
				atmosphere,
			);
			if (seed === undefined)
				return (
					<StudioSectionPage
						header={
							<StudioHistoryBackButton
								from={studioEntry}
								to="./atmospheres"
								params={{
									projectId: project.projectId,
								}}
							/>
						}
					>
						<p>Atmosphere not found.</p>
					</StudioSectionPage>
				);
			return (
				<StudioAtmosphereForm
					key={`${project.projectId}:${atmosphereUid}`}
					atmosphereUid={atmosphereUid}
					atmosphere={seed}
				/>
			);
		},
	}),
);
