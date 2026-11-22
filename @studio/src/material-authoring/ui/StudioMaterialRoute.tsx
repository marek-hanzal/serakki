import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioMaterialDetail } from "~studio/material-authoring/ui/StudioMaterialDetail";
import { StudioMaterialForm } from "~studio/material-authoring/ui/StudioMaterialForm";

/** The View reads the fresh Material; Edit and the View's own deletion keep the retained source. */
export const StudioMaterialRoute = createClientOnlyFn(
	({ mode }: { readonly mode: "detail" | "form" }) => {
		const route = getRouteApi(
			mode === "form"
				? "/_app/studio/$projectId/materials/$materialUid/form"
				: "/_app/studio/$projectId/materials/$materialUid/detail",
		);
		const { materialUid } = route.useParams();
		const { section = "artwork" } = route.useSearch();
		const project = useStudioProject();
		const material = project.config.materials.find(({ uid }) => uid === materialUid);
		const identity = JSON.stringify([
			project.projectId,
			"material",
			materialUid,
		]);
		const retained = useStudioRetainedSource(identity, material);
		const source = mode === "form" || section === "delete" ? retained : material;
		if (source === undefined)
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
		return mode === "form" ? (
			<StudioMaterialForm
				key={identity}
				materialUid={materialUid}
				material={source}
				section={section === "delete" ? "artwork" : section}
			/>
		) : (
			<StudioMaterialDetail
				key={identity}
				material={source}
				section={section}
			/>
		);
	},
);
