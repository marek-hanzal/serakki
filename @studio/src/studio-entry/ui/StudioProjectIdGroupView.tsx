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

const route = getRouteApi("/_app/studio/$projectId/groups/$groupUid");

export const StudioProjectIdGroupView = createClientOnlyFn(
	({ mode }: { readonly mode: "detail" | "form" | "delete" }) => {
		const { groupUid } = route.useParams();
		const project = useStudioProject();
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
							to="/studio/$projectId/groups"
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
);
