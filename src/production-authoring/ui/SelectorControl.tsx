import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ReactNode } from "react";
import { useMemo } from "react";
import { Asterisk, Box, Tags } from "lucide-react";
import { match } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";

interface SelectorControlProps {
	readonly allowAny?: boolean;
	readonly afterType?: ReactNode;
	readonly clearLabel?: string;
	readonly description?: ReactNode;
	readonly emptyLabel?: string;
	readonly error?: string;
	readonly includeItemFn?: (item: ItemSchema.Type) => boolean;
	readonly label?: string;
	readonly labelVisible?: boolean;
	readonly onChangeFn: (selector: SelectorSchema.Type) => void;
	readonly referenceLabel?: string;
	readonly value: SelectorSchema.Type;
}

/** Selects an exact definition, a named Group, or explicit Any within the consumer’s population. */
export const SelectorControl = ({
	allowAny = true,
	afterType,
	clearLabel,
	description,
	emptyLabel,
	error,
	includeItemFn,
	label,
	labelVisible = true,
	onChangeFn,
	referenceLabel,
	value,
}: SelectorControlProps) => {
	const project = useStudioProject();
	const { selfItem } = useLineAuthoring();
	const draftUid = selfItem?.uid;
	const draftGroups = selfItem?.groups;
	const membershipChanges = selfItem?.groupMembershipChanges;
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
				options={(
					[
						{
							value: "item",
							label: "Item",
							icon: Box,
							description: "Only the Item you choose.",
						},
						{
							value: "group",
							label: "Group",
							icon: Tags,
							description: "Any Item in the group you choose.",
						},
						{
							value: "any",
							label: "Any",
							icon: Asterisk,
							description: "Any Item will do.",
						},
					] as const
				).filter(({ value }) => allowAny || value !== "any")}
				onChangeFn={(type) => {
					if (type === value.type) return;
					onChangeFn(
						match(type)
							.with(
								"item",
								() =>
									({
										type: "item",
										itemUid: "",
									}) as const,
							)
							.with(
								"group",
								() =>
									({
										type: "group",
										group: "",
									}) as const,
							)
							.with(
								"any",
								() =>
									({
										type: "any",
									}) as const,
							)
							.exhaustive(),
					);
				}}
			/>
			{afterType}
			{match(value)
				.with(
					{
						type: "any",
					},
					() => null,
				)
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
							label={referenceLabel ?? "Item"}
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
							label={referenceLabel ?? "Group"}
							placeholder="Search group…"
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
