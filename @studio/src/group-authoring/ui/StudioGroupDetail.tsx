import type { z } from "zod";
import { Pencil } from "lucide-react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { StudioGroupSections } from "~studio/group-authoring/ui/StudioGroupSections";
import { GroupMembers } from "~studio/item-authoring/ui/GroupMembers";
import type { GroupSchema } from "~/group/schema/GroupSchema";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";

export const StudioGroupDetail = ({ group }: { readonly group: z.infer<typeof GroupSchema> }) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();
	const editActionRef = useStudioEditShortcut();
	const members = Array.from(project.config.itemById.values()).filter((item) =>
		item.groups?.includes(group.uid),
	);
	const params = {
		projectId: project.projectId,
		groupUid: group.uid,
	};
	return (
		<StudioSectionPage
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							from={studioEntry}
							to="./groups"
							params={{
								projectId: project.projectId,
							}}
						/>
					}
					title={
						<StudioSectionTitle
							section="Group"
							name={group.title}
						/>
					}
					action={
						<PrimaryButtonLink
							disabled={!navigation.enabled}
							data-action={`edit group ${group.uid}`}
							ref={editActionRef}
							from={studioEntry}
							to="./groups/$groupUid/form"
							params={params}
							className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
						>
							<Pencil className="size-4" />
							Edit
						</PrimaryButtonLink>
					}
				/>
			}
			secondaryNavigation={<StudioGroupSections groupUid={group.uid} />}
		>
			<div
				className="grid gap-4"
				data-ui="StudioGroupDetail"
			>
				<h2 className="font-semibold">Members</h2>
				<GroupMembers items={members} />
			</div>
		</StudioSectionPage>
	);
};
