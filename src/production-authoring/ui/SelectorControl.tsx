import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ReactNode } from "react";
import { useMemo } from "react";
import { useStore } from "@tanstack/react-form";
import { Tags } from "lucide-react";
import { match } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";

interface SelectorControlProps {
	readonly clearLabel?: string;
	readonly description?: ReactNode;
	readonly emptyLabel?: string;
	readonly error?: string;
	readonly includeItemFn?: (item: ItemSchema.Type) => boolean;
	readonly label?: string;
	readonly labelVisible?: boolean;
	readonly onChangeFn: (selector: SelectorSchema.Type) => void;
	readonly value: SelectorSchema.Type;
}

/** Selects one exact definition or one named Group from the current project and Item draft. */
export const SelectorControl = ({
	clearLabel,
	description,
	emptyLabel,
	error,
	includeItemFn,
	label,
	labelVisible = true,
	onChangeFn,
	value,
}: SelectorControlProps) => {
	const project = useStudioProject();
	const { form } = useFormSession();
	const draftUid = useStore(form.store, ({ values }) => values.uid);
	const draftGroups = useStore(form.store, ({ values }) => values.groups);
	const membershipChanges = useStore(form.store, ({ values }) => values.groupMembershipChanges);
	const groupOptions = useMemo(() => {
		const groups = new Set(draftGroups ?? []);
		for (const item of project.config.itemById.values()) {
			if (item.uid === draftUid) continue;
			for (const group of membershipChanges?.[item.uid] ?? item.groups ?? [])
				groups.add(group);
		}
		return [
			...groups,
		]
			.sort()
			.map((group) => ({
				id: group,
				label: group,
				terms: [
					group,
				],
			}));
	}, [
		draftUid,
		draftGroups,
		membershipChanges,
		project.config.itemById,
	]);
	return (
		<div
			className="grid min-w-0 gap-3"
			data-ui="StudioSelectorControl"
		>
			<StudioChoiceControl
				label={label ?? "Select"}
				labelVisible={labelVisible}
				description={description}
				value={value.type}
				options={[
					{
						value: "item",
						label: "Item",
					},
					{
						value: "group",
						label: "Group",
					},
				]}
				onChangeFn={(type) => {
					if (type === value.type) return;
					onChangeFn(
						type === "item"
							? {
									type: "item",
									itemUid: "",
								}
							: {
									type: "group",
									group: "",
								},
					);
				}}
			/>
			{match(value)
				.with(
					{
						type: "item",
					},
					({ itemUid }) => (
						<StudioItemReferenceControl
							clearLabel={clearLabel}
							emptyLabel={emptyLabel}
							error={error}
							includeItemFn={includeItemFn}
							label="Item"
							value={itemUid}
							onChangeFn={(selectedItemUid) =>
								onChangeFn({
									type: "item",
									itemUid: selectedItemUid,
								})
							}
						/>
					),
				)
				.with(
					{
						type: "group",
					},
					({ group }) => (
						<StudioSearchCombobox
							clearLabel={clearLabel}
							displaySelectedLabel
							emptyLabel="No Groups found. Assign a Group to an Item first."
							error={error}
							label="Group"
							options={groupOptions}
							value={group}
							renderPreviewFn={() => <Tags className="size-4 shrink-0 text-accent" />}
							onChangeFn={(selectedGroup) =>
								onChangeFn({
									type: "group",
									group: selectedGroup,
								})
							}
						/>
					),
				)
				.exhaustive()}
		</div>
	);
};
