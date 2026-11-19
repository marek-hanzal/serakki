import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioMaterialForm } from "~studio/material-authoring/ui/StudioMaterialForm";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

export const createStudioProjectIdMaterialsMaterialUidDetailViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/materials/$materialUid"
			| "/studio-demo/studio/$projectId/materials/$materialUid"
		>,
	) => ({
		component: () => {
			const { materialUid } = getRouteApi(routeId).useParams();
			const project = useStudioProject();
			const studioEntry = useStudioEntry();
			const material = project.config.materials.find(({ uid }) => uid === materialUid);
			const seed = useStudioRetainedSource(
				JSON.stringify([
					project.projectId,
					"material",
					materialUid,
				]),
				material,
			);
			if (seed === undefined)
				return (
					<StudioSectionPage
						header={
							<StudioHistoryBackButton
								from={studioEntry}
								to="./materials"
								params={{
									projectId: project.projectId,
								}}
							/>
						}
					>
						<p>Material not found.</p>
					</StudioSectionPage>
				);
			return (
				<StudioMaterialForm
					key={`${project.projectId}:${materialUid}`}
					materialUid={materialUid}
					material={seed}
				/>
			);
		},
	}),
);
