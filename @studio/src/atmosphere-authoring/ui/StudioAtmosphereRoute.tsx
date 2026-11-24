import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, useSearch } from "@tanstack/react-router";
import { StudioAtmosphereDetail } from "~studio/atmosphere-authoring/ui/StudioAtmosphereDetail";
import { StudioAtmosphereForm } from "~studio/atmosphere-authoring/ui/StudioAtmosphereForm";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";

export const StudioAtmosphereRoute = createClientOnlyFn(
	({ mode }: { readonly mode: "detail" | "form" }) => {
		const route = getRouteApi(
			mode === "form"
				? "/_app/studio/$projectId/atmospheres/$atmosphereUid/form"
				: "/_app/studio/$projectId/atmospheres/$atmosphereUid/detail",
		);
		const { atmosphereUid } = route.useParams();
		const { section = "general" } = route.useSearch();
		const phaseUid = useSearch({
			from: "/_app/studio/$projectId/atmospheres/$atmosphereUid/form",
			shouldThrow: false,
			select: (search) => search.phaseUid,
		});
		const project = useStudioProject();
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
							to="/studio/$projectId/atmospheres"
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
			/>
		);
	},
);
