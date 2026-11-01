import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { SpaceDestinationControl } from "~/authoring-form/ui/SpaceDestinationControl";
import {
	MousePointer2,
	Flame,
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
}: {
	readonly merge: ProductionDraft.Merge;
	readonly onChangeFn: (merge: ProductionDraft.Merge) => void;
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
							"Choose which Item or Group this one can be dropped **onto**. A Group accepts any one receiving Item whose definition belongs to it. For example, a Key can be dropped onto a Chest.\n\n**Dragged item** decides what happens to the Item you move. **Target item** decides what happens to the Item receiving it. **Merge output** adds any extra results near the receiving Item. Replace and Stack still require one exact resulting Item.\n\nThe reverse direction needs its own merge rule: Chest onto Key is a different interaction."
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
						error={sourceError}
						label="Dragged item"
						value={merge.action}
						options={[
							{
								description: (
									<Markdown>
										{
											"**Use** keeps the dragged item and drops it into the nearest free cell around the target after the interaction.\n\nThe item keeps its own timers and stored state. Active or queued production must finish before it can be used.\n"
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
											"**Consume** removes the dragged item.\n\nExample: **Match + Unlit Candle → Candle** consumes one Match.\n"
										}
									</Markdown>
								),
								label: "Consume",
								icon: <Flame className="size-4" />,
								value: "consume",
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
						error={targetError}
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
											"**Replace** swaps one target item for **Replace by** in the same cell.\n"
										}
									</Markdown>
								),
								label: "Replace",
								icon: <Replace className="size-4" />,
								value: "replace",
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
										: "Choose the replacement definition. It takes the target's place in the same cell."}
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
