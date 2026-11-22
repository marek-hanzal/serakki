import { createClientOnlyFn } from "@tanstack/react-start";
import { Gauge } from "lucide-react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioCatalogPage } from "~studio/authoring-shell/ui/StudioCatalogPage";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { useStudioCatalogSearch } from "~studio/authoring-shell/ui/useStudioCatalogSearch";

/** The primary Counter catalogue owns identities; Items choose their initial equipment separately. */
export const StudioCounters = createClientOnlyFn(() => {
	const project = useStudioProject();
	const search = useStudioCatalogSearch(project.config.counters);
	return (
		<StudioCatalogPage
			dataUi="StudioCounters"
			title="Counters"
			entity="counter"
			icon={Gauge}
			count={project.config.counters.length}
			matchCount={search.matches.length}
			search={search}
			back={
				<StudioHistoryBackButton
					to="/studio/$projectId/items/list"
					params={{
						projectId: project.projectId,
					}}
				/>
			}
			create={{
				"data-action": "create counter",
				to: "/studio/$projectId/counters/new",
				params: {
					projectId: project.projectId,
				},
			}}
		>
			<div className="ak-list grid">
				{search.matches.map((counter) => (
					<StudioReferenceRow
						key={counter.uid}
						title={counter.title}
						leading={<Gauge className="size-6 shrink-0 text-accent" />}
						link={{
							"data-action": `open counter ${counter.uid}`,
							to: "/studio/$projectId/counters/$counterUid/detail",
							params: {
								projectId: project.projectId,
								counterUid: counter.uid,
							},
						}}
					/>
				))}
			</div>
		</StudioCatalogPage>
	);
});
