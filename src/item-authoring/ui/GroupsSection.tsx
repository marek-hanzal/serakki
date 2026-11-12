import { useState } from "react";
import { useStore } from "@tanstack/react-form";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { GroupMembershipControl } from "~/item-authoring/ui/GroupMembershipControl";
import { GroupMembers } from "~/item-authoring/ui/GroupMembers";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";

/** Item editing owns only its own memberships; Group editing owns its other members. */
export const GroupsSection = () => {
	const { form, project } = useFormSession();
	const studioEntry = useStudioEntry();
	const itemUid = useStore(form.store, (state) => state.values.uid);
	const groups = useStore(form.store, (state) => state.values.groups);
	const [selectedGroup, setSelectedGroupFn] = useState<string>();
	const knownGroups = project.config.groups;
	const groupUid =
		selectedGroup !== undefined && knownGroups.some(({ uid }) => uid === selectedGroup)
			? selectedGroup
			: (groups?.[0] ?? knownGroups[0]?.uid);
	const members = [
		...project.config.itemById.values(),
	].filter((item) =>
		item.uid === itemUid
			? groups?.includes(groupUid ?? "")
			: item.groups?.includes(groupUid ?? ""),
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
					<div className="flex items-center gap-3">
						<StudioSelect
							label="Group"
							actionLabel="group"
							value={groupUid}
							options={knownGroups.map(({ uid, title }) => ({
								value: uid,
								label: title,
							}))}
							onChangeFn={setSelectedGroupFn}
						/>
						<LinkButtonLink
							data-action={`open group ${groupUid}`}
							from={studioEntry}
							to="./groups/$groupUid/detail"
							params={{
								projectId: project.projectId,
								groupUid,
							}}
						>
							View Group
						</LinkButtonLink>
					</div>
					<GroupMembers items={members} />
				</div>
			)}
		</div>
	);
};
