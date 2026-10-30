import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { ConditionForm } from "~/condition/ui/ConditionForm";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";

export const createStudioProjectIdConditionsConditionUidDetailViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/conditions/$conditionUid"
			| "/my/studio/$projectId/conditions/$conditionUid"
			| "/studio-demo/studio/$projectId/conditions/$conditionUid",
	) => ({
		component: () => {
			const { conditionUid } = getRouteApi(routeId).useParams();
			const project = useStudioProject();
			const studioEntry = useStudioEntry();
			const condition = project.config.conditions.find(({ uid }) => uid === conditionUid);
			const seed = useStudioRetainedSource(
				JSON.stringify([
					project.projectId,
					"condition",
					conditionUid,
				]),
				condition,
			);
			if (seed === undefined)
				return (
					<StudioSectionPage
						header={
							<StudioHistoryBackButton
								from={studioEntry}
								to="./conditions"
								params={{
									projectId: project.projectId,
								}}
							/>
						}
					>
						<p>Condition not found.</p>
					</StudioSectionPage>
				);
			return (
				<ConditionForm
					key={`${project.projectId}:${conditionUid}`}
					conditionUid={conditionUid}
					condition={seed}
				/>
			);
		},
	}),
);
