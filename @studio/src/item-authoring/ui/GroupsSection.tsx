import type { IdSchema } from "~/game-value/schema/IdSchema";
import { useState } from "react";
import { useStore } from "@tanstack/react-form";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { GroupMembershipControl } from "~studio/item-authoring/ui/GroupMembershipControl";
import { GroupMembers } from "~studio/item-authoring/ui/GroupMembers";
import { StudioSelect } from "~studio/studio-control/ui/StudioSelect";
import { readStudioFieldErrorFn } from "~studio/studio-control/fn/readStudioFieldErrorFn";

/** Item editing owns only its own memberships; Group editing owns its other members. */
export const GroupsSection = () => {
	const { form, project } = useFormSession();
	const itemUid = useStore(form.store, (state) => state.values.uid);
	const groups = useStore(form.store, (state) => state.values.groups);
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
			<form.AppField name="groups">
				{(field) => (
					<GroupMembershipControl
						groups={field.state.value ?? []}
						knownGroups={knownGroups}
						onChangeFn={(next) =>
							field.handleChange(next.length === 0 ? undefined : next)
						}
						error={readStudioFieldErrorFn(field.state.meta.errors)}
					/>
				)}
			</form.AppField>
			{groupUid === undefined ? null : (
				<div className="grid gap-4">
					<StudioSelect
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
