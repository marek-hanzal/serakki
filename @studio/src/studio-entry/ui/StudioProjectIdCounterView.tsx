import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { match } from "ts-pattern";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioCounterDetail } from "~studio/counter-authoring/ui/StudioCounterDetail";
import { StudioCounterDelete } from "~studio/counter-authoring/ui/StudioCounterDelete";
import { StudioCounterForm } from "~studio/counter-authoring/ui/StudioCounterForm";

const route = getRouteApi("/_app/studio/$projectId/counters/$counterUid");

export const StudioProjectIdCounterView = createClientOnlyFn(
	({ mode }: { readonly mode: "detail" | "form" | "delete" }) => {
		const { counterUid } = route.useParams();
		const project = useStudioProject();
		const counter = project.config.counters.find(({ uid }) => uid === counterUid);
		const identity = JSON.stringify([
			project.projectId,
			counterUid,
		]);
		const retained = useStudioRetainedSource(identity, counter);
		const source = mode === "detail" ? counter : retained;
		if (source === undefined)
			return (
				<StudioSectionPage
					header={
						<StudioHistoryBackButton
							to="/studio/$projectId/counters"
							params={{
								projectId: project.projectId,
							}}
						/>
					}
				>
					<p>Counter not found.</p>
				</StudioSectionPage>
			);
		return match(mode)
			.with("detail", () => (
				<StudioCounterDetail
					key={identity}
					counter={source}
				/>
			))
			.with("form", () => (
				<StudioCounterForm
					key={identity}
					counterUid={counterUid}
					counter={source}
				/>
			))
			.with("delete", () => (
				<StudioCounterDelete
					key={identity}
					counter={source}
				/>
			))
			.exhaustive();
	},
);
