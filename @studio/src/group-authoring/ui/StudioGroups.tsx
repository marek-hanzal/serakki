import type { z } from "zod";
import type { GroupSchema } from "~/group/schema/GroupSchema";
import { StudioVirtualCollection } from "~studio/studio-control/ui/StudioVirtualCollection";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Tags } from "lucide-react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioCatalogPage } from "~studio/authoring-shell/ui/StudioCatalogPage";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { useStudioCatalogSearch } from "~studio/authoring-shell/ui/useStudioCatalogSearch";

const readGroupUidFn = (group: z.infer<typeof GroupSchema>) => group.uid;

/** Global Group identities own member editing; Items only choose their own membership. */
export const StudioGroups = createClientOnlyFn(() => {
	const project = useStudioProject();
	const search = useStudioCatalogSearch(project.config.groups);
	return (
		<StudioCatalogPage
			dataUi="StudioGroups"
			title="Groups"
			entity="group"
			icon={Tags}
			count={project.config.groups.length}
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
				"data-action": "create group",
				to: "/studio/$projectId/groups/new",
				params: {
					projectId: project.projectId,
				},
			}}
		>
			<div className="ak-list">
				<StudioVirtualCollection
					items={search.matches}
					itemKeyFn={readGroupUidFn}
					estimatedRowHeight={80}
					gapRem={0}
					renderItemFn={(group) => (
						<StudioReferenceRow
							title={group.title}
							leading={<Tags className="size-6 shrink-0 text-accent" />}
							link={{
								"data-action": `open group ${group.uid}`,
								to: "/studio/$projectId/groups/$groupUid/detail",
								params: {
									projectId: project.projectId,
									groupUid: group.uid,
								},
							}}
						/>
					)}
				/>
			</div>
		</StudioCatalogPage>
	);
});
