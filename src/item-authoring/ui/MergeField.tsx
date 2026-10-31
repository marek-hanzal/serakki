import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { SpaceDestinationControl } from "~/authoring-form/ui/SpaceDestinationControl";
import {
	MousePointer2,
	Flame,
	Coins,
	DoorOpen,
	History,
	Sparkles,
	ShieldCheck,
	Trash2,
	Replace,
	Layers,
	Undo2,
} from "lucide-react";

import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { SectionEnd } from "~/ui/ui/SectionEnd";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";

import { isMatching, match, P } from "ts-pattern";

/** Edits the target, effects, replacement, and optional outcome of one merge definition. */
export const MergeField = ({
	merge,
	onChangeFn,
	sourceUnitsEnabled,
	targetUnitsEnabled,
}: {
	readonly merge: ProductionDraft.Merge;
	readonly onChangeFn: (merge: ProductionDraft.Merge) => void;
	readonly sourceUnitsEnabled: boolean;
	readonly targetUnitsEnabled: boolean;
}) => {
	const project = useStudioProject();
	const validationIssues = useFormValidationIssues(merge);
	const sourceError = readStudioFormValidationErrorFn(validationIssues, "action");
	const targetError = readStudioFormValidationErrorFn(validationIssues, "effect");
	const selectedSpaceKind = match(merge)
		.with(
			{
				action: "space",
				space: {
					type: "space",
				},
			},
			() => "exact" as const,
		)
		.with(
			{
				action: "space",
				space: "previous",
			},
			() => "previous" as const,
		)
		.with(
			{
				action: "space",
				space: {
					type: "inventory",
				},
			},
			() => "inventory" as const,
		)
		.otherwise(() => undefined);
	const spaceActionLabels = {
		exact: "Space",
		previous: "Previous Space",
		inventory: "Inventory",
	};
	const spaceActionLabel = spaceActionLabels[selectedSpaceKind ?? "exact"];
	const selectSpaceFn = (space: SpaceDestinationSchema.Type) => {
		if (merge.action === "space" && merge.space === space) return;
		const effect = isMatching(
			{
				effect: P.union("replace", "stack"),
			},
			merge,
		)
			? {
					effect: merge.effect,
					result: merge.result,
				}
			: {
					effect: merge.effect,
				};
		onChangeFn({
			...effect,
			action: "space",
			space,
			outcome: merge.outcome,
		});
	};
	const destinationControl = match(merge)
		.with(
			{
				action: "space",
				space: "previous",
			},
			() => <div />,
		)
		.with(
			{
				action: "space",
			},
			(spaceMerge) => (
				<SpaceDestinationControl
					kindEditable={false}
					error={readStudioFormValidationErrorFn(validationIssues, "space")}
					value={spaceMerge.space}
					onChangeFn={(space) =>
						onChangeFn({
							...spaceMerge,
							space,
						})
					}
				/>
			),
		)
		.otherwise((itemMerge) => (
			<SelectorControl
				description={
					<Markdown>
						{
							"Choose which Item this one can be dropped **onto**. For example, a Key can be dropped onto a Chest.\n\n**Dragged item** decides what happens to the Item you move. **Target item** decides what happens to the Item receiving it. **Merge output** adds any extra results near the receiving Item.\n\nThe reverse direction needs its own merge rule: Chest onto Key is a different interaction."
						}
					</Markdown>
				}
				error={readStudioFormValidationErrorFn(validationIssues, "target")}
				label="Merge with"
				value={itemMerge.target}
				onChangeFn={(target) =>
					onChangeFn({
						...itemMerge,
						target,
					})
				}
			/>
		));
	return (
		<div className="grid gap-[var(--ak-viewport-gap)]">
			<StudioFormCard>
				<article className="grid grid-cols-2 items-start gap-[var(--ak-panel-padding)]">
					<StudioChoiceControl
						error={
							sourceError !== undefined &&
							merge.action === "spend" &&
							!sourceUnitsEnabled
								? "Enable Units on this item before selecting Spend."
								: sourceError
						}
						label="Dragged item"
						value={merge.action}
						options={[
							{
								description: (
									<Markdown>
										{
											"**Use** keeps the dragged item and drops it into the nearest free cell around the target after the interaction.\n\nItems with Units, Lifetime or Interval state, stored inputs or production work cannot be reused this way. A plain reusable tool works well.\n"
										}
									</Markdown>
								),
								label: "Use",
								icon: <MousePointer2 className="size-4" />,
								value: "use",
							},
							{
								description: (
									<Markdown>
										{
											"**Consume** removes one dragged item, not one Unit.\n\nExample: **Match + Unlit Candle → Candle** consumes one Match.\n"
										}
									</Markdown>
								),
								label: "Consume",
								icon: <Flame className="size-4" />,
								value: "consume",
							},
							{
								description: (
									<Markdown>
										{
											"**Spend** removes one Unit from the dragged item and keeps it in place.\n\nAt zero Units, that item ends and may run one of the ending jobs you added in Units.\n"
										}
									</Markdown>
								),
								disabled: !sourceUnitsEnabled,
								label: "Spend",
								icon: <Coins className="size-4" />,
								value: "spend",
							},
							{
								label: spaceActionLabel,
								icon: <DoorOpen className="size-4" />,
								menuOptions: [
									{
										id: "exact",
										selected: selectedSpaceKind === "exact",
										label: "Space",
										description:
											"Move the dropped Item into the shared global instance of a named Space.",
										icon: <DoorOpen className="size-5" />,
										onSelectFn: () =>
											selectSpaceFn(
												isMatching(
													{
														action: "space",
														space: {
															type: "space",
														},
													},
													merge,
												)
													? merge.space
													: {
															type: "space",
															spaceUid:
																project.config.spaces[0]?.uid ?? "",
														},
											),
									},
									{
										id: "previous",
										selected: selectedSpaceKind === "previous",
										label: "Previous Space",
										description:
											"Move the dropped item to the last space left. Without history, the merge is rejected.",
										icon: <History className="size-5" />,
										onSelectFn: () => selectSpaceFn("previous"),
									},
									{
										id: "inventory",
										selected: selectedSpaceKind === "inventory",
										label: "Inventory",
										description:
											"Move the dropped Item into the receiving Item's own storage area, called its Inventory.",
										icon: <Sparkles className="size-5" />,
										onSelectFn: () =>
											selectSpaceFn(
												isMatching(
													{
														action: "space",
														space: {
															type: "inventory",
														},
													},
													merge,
												)
													? merge.space
													: {
															type: "inventory",
															spaceUid:
																project.config.spaces?.[0]?.uid ??
																"",
														},
											),
									},
								],
								value: "space",
							},
						]}
						onChangeFn={(action) => {
							if (action === merge.action) return;
							if (action === "space") return;
							const effect = isMatching(
								{
									effect: P.union("replace", "stack"),
								},
								merge,
							)
								? {
										effect: merge.effect,
										result: merge.result,
									}
								: {
										effect: merge.effect,
									};
							onChangeFn({
								...effect,
								action,
								target:
									merge.action === "space"
										? {
												type: "item",
												itemUid: "",
											}
										: merge.target,
								outcome: merge.outcome,
							});
						}}
					/>
					{destinationControl}
					<StudioChoiceControl
						error={
							targetError !== undefined &&
							merge.effect === "spend" &&
							!targetUnitsEnabled
								? "Selected target must have Units enabled before choosing Spend."
								: targetError
						}
						label="Target item"
						value={merge.effect}
						options={[
							{
								label: "Stack",
								value: "stack",
								icon: <Layers className="size-4" />,
								description: (
									<Markdown>
										Preserve the exact target and its work asleep beneath a
										fresh form. Restore returns it later with its current
										preserved state.
									</Markdown>
								),
							},
							{
								label: "Restore",
								value: "restore",
								icon: <Undo2 className="size-4" />,
								description: (
									<Markdown>
										Retire the target and restore its immediate predecessor at
										its current location. If it has no predecessor, remove it.
									</Markdown>
								),
							},
							{
								description: (
									<Markdown>
										{
											"**Keep** leaves the target item unchanged.\n\nThe dragged item and optional merge output still do their part. Useful for keys, tools or payments.\n"
										}
									</Markdown>
								),
								label: "Keep",
								icon: <ShieldCheck className="size-4" />,
								value: "keep",
							},
							{
								description: (
									<Markdown>{"**Remove** deletes one target item.\n"}</Markdown>
								),
								label: "Remove",
								icon: <Trash2 className="size-4" />,
								value: "remove",
							},
							{
								description: (
									<Markdown>
										{
											"**Replace** swaps one target item for **Replace by** in the same cell.\n\nUnits transfer only to a compatible replacement.\n"
										}
									</Markdown>
								),
								label: "Replace",
								icon: <Replace className="size-4" />,
								value: "replace",
							},
							{
								description: (
									<Markdown>
										{
											"**Spend** removes one Unit from the target and leaves it in place.\n\nAt zero Units, that item ends and may run one of the ending jobs you added in Units.\n"
										}
									</Markdown>
								),
								disabled: !targetUnitsEnabled,
								label: "Spend",
								icon: <Coins className="size-4" />,
								value: "spend",
							},
						]}
						onChangeFn={(effect) =>
							onChangeFn(
								isMatching(P.union("replace", "stack"), effect)
									? {
											...merge,
											effect,
											result: isMatching(
												{
													effect: P.union("replace", "stack"),
												},
												merge,
											)
												? merge.result
												: "",
										}
									: {
											...(isMatching(
												{
													action: "space",
												},
												merge,
											)
												? {
														action: merge.action,
														space: merge.space,
													}
												: {
														action: merge.action,
														target: merge.target,
													}),
											effect,
											outcome: merge.outcome,
										},
							)
						}
					/>
					{isMatching(
						{
							effect: P.union("replace", "stack"),
						},
						merge,
					) ? (
						<StudioItemReferenceControl
							description={
								<Markdown>
									{merge.effect === "stack"
										? "Choose the fresh active form. The original target sleeps with its preserved state; its Inventory rooms stay alive."
										: "Choose the replacement definition. The target's existing compatible Unit-transfer policy applies."}
								</Markdown>
							}
							error={readStudioFormValidationErrorFn(validationIssues, "result")}
							label={merge.effect === "stack" ? "Active form" : "Replace by"}
							value={merge.result}
							onChangeFn={(result) =>
								onChangeFn({
									...merge,
									result,
								})
							}
						/>
					) : null}
				</article>
				<SectionEnd />
			</StudioFormCard>
			<StudioFormSection
				description={
					<Markdown>
						{
							"Choose what else happens after the dragged item and receiver are handled. For example, using a key on a chest can remove the chest and drop treasure. Leave this empty if changing the two items is the whole result.\n\nAdd outcome sets for different possible results. Rules decide which sets are available; if several qualify, their weights choose one. Every roll in the chosen set is then checked; chance and individual rules can still prevent some results. If there is no eligible set, the merge creates nothing extra.\n"
						}
					</Markdown>
				}
				title="Merge outcome"
			>
				<StudioFormCard>
					<OutcomeControl
						value={merge.outcome}
						onChangeFn={(outcome) =>
							onChangeFn({
								...merge,
								outcome,
							})
						}
					/>
				</StudioFormCard>
			</StudioFormSection>
		</div>
	);
};
