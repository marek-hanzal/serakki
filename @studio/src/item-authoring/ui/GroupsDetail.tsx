import type { IdSchema } from "~/game-value/schema/IdSchema";
import { useState } from "react";
import { Tags } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioSelect } from "~studio/studio-control/ui/StudioSelect";
import { GroupMembers } from "~studio/item-authoring/ui/GroupMembers";
import { Status } from "~studio/ui/ui/Status";

/** Explores the saved definition memberships without inventing runtime identities. */
export const GroupsDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const project = useStudioProject();
	const [selectedGroup, setSelectedGroupFn] = useState<IdSchema.Type>();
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
				sortBy="label"
				fill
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
