import { useState } from "react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import { GroupMembers } from "~/item-authoring/ui/GroupMembers";

/** Explores the saved definition memberships without inventing runtime identities. */
export const GroupsDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const project = useStudioProject();
	const [selectedGroup, setSelectedGroupFn] = useState<string>();
	const groups = item.groups ?? [];
	const group =
		selectedGroup !== undefined && groups.includes(selectedGroup) ? selectedGroup : groups[0];
	if (group === undefined)
		return (
			<p
				className="text-sm text-muted"
				data-ui="ItemGroupsDetail"
			>
				This Item does not belong to a group. Choose Edit to assign memberships.
			</p>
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
					label: value,
				}))}
				onChangeFn={setSelectedGroupFn}
			/>
			<p className="text-sm text-muted">
				Other Item definitions in “{group}”. Choose Edit to add or remove memberships in one
				draft.
			</p>
			<GroupMembers
				items={[
					...project.config.itemById.values(),
				].filter((member) => member.uid !== item.uid && member.groups?.includes(group))}
			/>
		</div>
	);
};
