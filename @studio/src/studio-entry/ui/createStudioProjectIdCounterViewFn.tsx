import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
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
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

export const createStudioProjectIdCounterViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/counters/$counterUid/detail"
			| "/studio-demo/studio/$projectId/counters/$counterUid/detail"
			| "/desktop/studio/$projectId/counters/$counterUid/form"
			| "/studio-demo/studio/$projectId/counters/$counterUid/form"
			| "/desktop/studio/$projectId/counters/$counterUid/delete"
			| "/studio-demo/studio/$projectId/counters/$counterUid/delete"
		>,
		mode: "detail" | "form" | "delete",
	) => ({
		component: () => {
			const { counterUid } = getRouteApi(routeId).useParams();
			const project = useStudioProject();
			const studioEntry = useStudioEntry();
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
								from={studioEntry}
								to="./counters"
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
	}),
);
