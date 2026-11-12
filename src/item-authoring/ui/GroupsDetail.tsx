import { useState } from "react";
import { Tags } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import { GroupMembers } from "~/item-authoring/ui/GroupMembers";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { Status } from "~/ui/ui/Status";

/** Explores the saved definition memberships without inventing runtime identities. */
export const GroupsDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const [selectedGroup, setSelectedGroupFn] = useState<string>();
	const groups = item.groups ?? [];
	const group =
		selectedGroup !== undefined && groups.includes(selectedGroup) ? selectedGroup : groups[0];
	if (group === undefined)
		return (
			<Status
				dataUi="ItemGroupsDetail"
				icon={Tags}
				size="large"
				variant="flat"
				title="No groups yet"
				description="Choose Edit to add this Item to a group and explore its members."
			/>
		);
	return (
		<div
			className="grid gap-4"
			data-ui="ItemGroupsDetail"
		>
			<StudioSelect
				label="Group"
				actionLabel="group"
				value={group}
				options={groups.map((value) => ({
					value,
					label:
						project.config.groups.find(({ uid }) => uid === value)?.title ??
						"Missing Group",
				}))}
				onChangeFn={setSelectedGroupFn}
			/>
			<LinkButtonLink
				data-action={`open group ${group}`}
				from={studioEntry}
				to="./groups/$groupUid/detail"
				params={{
					projectId: project.projectId,
					groupUid: group,
				}}
			>
				View Group
			</LinkButtonLink>
			<p className="text-sm text-muted">
				Other members of this Group. Choose Edit to change this Item’s memberships.
			</p>
			<GroupMembers
				items={[
					...project.config.itemById.values(),
				].filter((member) => member.uid !== item.uid && member.groups?.includes(group))}
			/>
		</div>
	);
};
