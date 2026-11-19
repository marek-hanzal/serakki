import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { StudioAtmosphereDetail } from "~studio/atmosphere-authoring/ui/StudioAtmosphereDetail";
import { StudioAtmosphereForm } from "~studio/atmosphere-authoring/ui/StudioAtmosphereForm";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

export const createStudioProjectIdAtmosphereViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/atmospheres/$atmosphereUid/detail"
			| "/studio-demo/studio/$projectId/atmospheres/$atmosphereUid/detail"
			| "/desktop/studio/$projectId/atmospheres/$atmosphereUid/form"
			| "/studio-demo/studio/$projectId/atmospheres/$atmosphereUid/form"
		>,
		mode: "detail" | "form",
	) => ({
		component: () => {
			const route = getRouteApi(routeId);
			const { atmosphereUid } = route.useParams();
			const { section = "general", phaseUid } = route.useSearch();
			const project = useStudioProject();
			const studioEntry = useStudioEntry();
			const atmosphere = project.config.atmospheres.find(({ uid }) => uid === atmosphereUid);
			const identity = JSON.stringify([
				project.projectId,
				atmosphereUid,
			]);
			const retained = useStudioRetainedSource(identity, atmosphere);
			const source = mode === "form" || section === "delete" ? retained : atmosphere;
			if (source === undefined)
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
			return mode === "form" ? (
				<StudioAtmosphereForm
					key={identity}
					atmosphereUid={atmosphereUid}
					atmosphere={source}
					section={section === "timeline" ? "timeline" : "general"}
					phaseUid={phaseUid}
				/>
			) : (
				<StudioAtmosphereDetail
					key={identity}
					atmosphere={source}
					section={section}
					phaseUid={phaseUid}
				/>
			);
		},
	}),
);
