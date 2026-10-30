import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { InfluenceForm } from "~/influence/ui/InfluenceForm";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";

export const createStudioProjectIdInfluencesInfluenceUidDetailViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/influences/$influenceUid"
			| "/my/studio/$projectId/influences/$influenceUid"
			| "/studio-demo/studio/$projectId/influences/$influenceUid",
	) => ({
		component: () => {
			const { influenceUid } = getRouteApi(routeId).useParams();
			const project = useStudioProject();
			const studioEntry = useStudioEntry();
			const influence = project.config.influences.find(({ uid }) => uid === influenceUid);
			const seed = useStudioRetainedSource(
				JSON.stringify([
					project.projectId,
					"influence",
					influenceUid,
				]),
				influence,
			);
			if (seed === undefined)
				return (
					<StudioSectionPage
						header={
							<StudioHistoryBackButton
								from={studioEntry}
								to="./influences"
								params={{
									projectId: project.projectId,
								}}
							/>
						}
					>
						<p>Influence not found.</p>
					</StudioSectionPage>
				);
			return (
				<InfluenceForm
					key={`${project.projectId}:${influenceUid}`}
					influenceUid={influenceUid}
					influence={seed}
				/>
			);
		},
	}),
);
