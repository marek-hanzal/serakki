import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { match } from "ts-pattern";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioGroupDetail } from "~studio/group-authoring/ui/StudioGroupDetail";
import { StudioGroupDelete } from "~studio/group-authoring/ui/StudioGroupDelete";
import { StudioGroupForm } from "~studio/group-authoring/ui/StudioGroupForm";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

export const createStudioProjectIdGroupViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/groups/$groupUid/detail"
			| "/studio-demo/studio/$projectId/groups/$groupUid/detail"
			| "/desktop/studio/$projectId/groups/$groupUid/form"
			| "/studio-demo/studio/$projectId/groups/$groupUid/form"
			| "/desktop/studio/$projectId/groups/$groupUid/delete"
			| "/studio-demo/studio/$projectId/groups/$groupUid/delete"
		>,
		mode: "detail" | "form" | "delete",
	) => ({
		component: () => {
			const { groupUid } = getRouteApi(routeId).useParams();
			const project = useStudioProject();
			const studioEntry = useStudioEntry();
			const group = project.config.groups.find(({ uid }) => uid === groupUid);
			const identity = JSON.stringify([
				project.projectId,
				groupUid,
			]);
			const retained = useStudioRetainedSource(identity, group);
			const source = mode === "detail" ? group : retained;
			if (source === undefined)
				return (
					<StudioSectionPage
						header={
							<StudioHistoryBackButton
								from={studioEntry}
								to="./groups"
								params={{
									projectId: project.projectId,
								}}
							/>
						}
					>
						<p>Group not found.</p>
					</StudioSectionPage>
				);
			return match(mode)
				.with("detail", () => (
					<StudioGroupDetail
						key={identity}
						group={source}
					/>
				))
				.with("form", () => (
					<StudioGroupForm
						key={identity}
						groupUid={groupUid}
						group={source}
					/>
				))
				.with("delete", () => (
					<StudioGroupDelete
						key={identity}
						group={source}
					/>
				))
				.exhaustive();
		},
	}),
);
