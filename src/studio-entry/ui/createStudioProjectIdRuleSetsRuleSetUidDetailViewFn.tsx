import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { RuleSetForm } from "~/ruleset/ui/RuleSetForm";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";

export const createStudioProjectIdRuleSetsRuleSetUidDetailViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/rulesets/$ruleSetUid"
			| "/my/studio/$projectId/rulesets/$ruleSetUid"
			| "/studio-demo/studio/$projectId/rulesets/$ruleSetUid",
	) => ({
		component: () => {
			const { ruleSetUid } = getRouteApi(routeId).useParams();
			const project = useStudioProject();
			const studioEntry = useStudioEntry();
			const ruleSet = project.config.ruleSets.find(({ uid }) => uid === ruleSetUid);
			const seed = useStudioRetainedSource(
				JSON.stringify([
					project.projectId,
					"ruleSet",
					ruleSetUid,
				]),
				ruleSet,
			);
			if (seed === undefined)
				return (
					<StudioSectionPage
						header={
							<StudioHistoryBackButton
								from={studioEntry}
								to="./rulesets"
								params={{
									projectId: project.projectId,
								}}
							/>
						}
					>
						<p>Rule set not found.</p>
					</StudioSectionPage>
				);
			return (
				<RuleSetForm
					key={`${project.projectId}:${ruleSetUid}`}
					ruleSetUid={ruleSetUid}
					ruleSet={seed}
				/>
			);
		},
	}),
);
