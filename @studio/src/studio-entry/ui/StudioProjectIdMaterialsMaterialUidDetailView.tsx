import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioMaterialForm } from "~studio/material-authoring/ui/StudioMaterialForm";

const route = getRouteApi("/_app/studio/$projectId/materials/$materialUid");

export const StudioProjectIdMaterialsMaterialUidDetailView = createClientOnlyFn(() => {
	const { materialUid } = route.useParams();
	const project = useStudioProject();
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
						to="/studio/$projectId/materials"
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
});
