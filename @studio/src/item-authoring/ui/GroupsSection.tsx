import type { IdSchema } from "~/game-value/schema/IdSchema";
import { useState } from "react";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { GroupMembershipControl } from "~studio/item-authoring/ui/GroupMembershipControl";
import { GroupMembers } from "~studio/item-authoring/ui/GroupMembers";
import { Select } from "~/primitive/ui/Select";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";

/** Item editing owns only its own memberships; Group editing owns its other members. */
export const GroupsSection = () => {
	const { value, editFn, validationIssues, project } = useFormSession();
	const itemUid = value.uid;
	const groups = value.groups;
	const [selectedGroup, setSelectedGroupFn] = useState<IdSchema.Type>();
	const knownGroups = project.config.groups;
	const groupUid =
		selectedGroup !== undefined && knownGroups.some(({ uid }) => uid === selectedGroup)
			? selectedGroup
			: (groups?.[0] ?? knownGroups[0]?.uid);
	const members = [
		...project.config.itemById.values(),
	].filter((item) =>
		item.uid === itemUid
			? groups?.includes(groupUid ?? 0)
			: item.groups?.includes(groupUid ?? 0),
	);
	return (
		<div
			className="grid gap-6"
			data-ui="ItemGroupsSection"
		>
			<GroupMembershipControl
				groups={groups ?? []}
				knownGroups={knownGroups}
				onChangeFn={(next) =>
					editFn({
						groups: next.length === 0 ? undefined : next,
					})
				}
				error={readStudioFormValidationErrorFn(validationIssues, "groups")}
			/>
			{groupUid === undefined ? null : (
				<div className="grid gap-4">
					<Select
						sortBy="label"
						fill
						label="Group"
						actionLabel="group"
						value={groupUid}
						options={knownGroups.map(({ uid, title }) => ({
							value: uid,
							label: title,
						}))}
						onChangeFn={setSelectedGroupFn}
					/>
					<GroupMembers items={members} />
				</div>
			)}
		</div>
	);
};
