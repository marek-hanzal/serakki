import { useMemo, useState } from "react";
import { useStore } from "@tanstack/react-form";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { GroupMembershipControl } from "~/item-authoring/ui/GroupMembershipControl";
import { GroupMembers } from "~/item-authoring/ui/GroupMembers";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";

/** Group membership edits share the current Item's one draft and atomic Save/Discard. */
export const GroupsSection = () => {
	const { form, project } = useFormSession();
	const itemUid = useStore(form.store, (state) => state.values.uid);
	const groups = useStore(form.store, (state) => state.values.groups);
	const changes = useStore(form.store, (state) => state.values.groupMembershipChanges);
	const [selectedGroup, setSelectedGroupFn] = useState<string>();
	const items = useMemo(
		() =>
			[
				...project.config.itemById.values(),
			].map((item) => {
				if (item.uid === itemUid)
					return {
						...item,
						groups,
					};
				if (changes !== undefined && Object.hasOwn(changes, item.uid))
					return {
						...item,
						groups: changes[item.uid],
					};
				return item;
			}),
		[
			project.config.itemById,
			itemUid,
			groups,
			changes,
		],
	);
	const knownGroups = useMemo(
		() =>
			[
				...new Set([
					...(groups ?? []),
					...items.flatMap((item) => item.groups ?? []),
				]),
			].sort(),
		[
			items,
			groups,
		],
	);
	const group =
		selectedGroup !== undefined && knownGroups.includes(selectedGroup)
			? selectedGroup
			: (groups?.[0] ?? knownGroups[0]);
	const members = items.filter(
		(item) => item.uid !== itemUid && group !== undefined && item.groups?.includes(group),
	);
	const changeMembershipFn = (memberUid: string, add: boolean) => {
		if (group === undefined) return;
		const member = items.find(({ uid }) => uid === memberUid);
		if (member === undefined) return;
		const memberGroups = member.groups ?? [];
		const next = add
			? [
					...new Set([
						...memberGroups,
						group,
					]),
				]
			: memberGroups.filter((value) => value !== group);
		const updates = {
			...changes,
			[memberUid]: next,
		};
		if (
			JSON.stringify(next) ===
			JSON.stringify(project.config.itemById.get(memberUid)?.groups ?? [])
		)
			delete updates[memberUid];
		form.setFieldValue("groupMembershipChanges", updates);
	};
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
			{group === undefined ? (
				<p className="text-sm text-muted">
					Assign this Item to a group to explore its members.
				</p>
			) : (
				<div className="grid gap-4">
					<StudioSelect
						label="Group"
						actionLabel="group"
						value={group}
						options={knownGroups.map((value) => ({
							value,
							label: value,
						}))}
						onChangeFn={setSelectedGroupFn}
					/>
					<p className="text-sm text-muted">
						Membership edits below remain in this draft. Save commits all changed Items
						together; Discard removes every pending membership edit.
					</p>
					<GroupMembers
						items={members.map((member) => ({
							...member,
							groups: [
								...(member.groups ?? []),
							],
						}))}
						onRemoveFn={(uid) => changeMembershipFn(uid, false)}
					/>
					<StudioItemReferenceControl
						label="Add member"
						emptyLabel="No other Items are available to add."
						value=""
						includeItemFn={(item) =>
							item.uid !== itemUid && !members.some(({ uid }) => uid === item.uid)
						}
						onChangeFn={(uid) => changeMembershipFn(uid, true)}
					/>
				</div>
			)}
		</div>
	);
};
