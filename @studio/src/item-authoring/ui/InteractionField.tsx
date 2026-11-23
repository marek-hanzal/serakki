import { useMemo } from "react";
import { ConditionControl } from "~studio/condition/ui/ConditionControl";
import type { InteractionParticipant } from "~studio/item-apply-receive/type/InteractionParticipant";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { SelectorControl } from "~studio/item-definition/ui/SelectorControl";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { OutcomeControl } from "~studio/production-authoring/ui/OutcomeControl";
import { LineAuthoringContext } from "~studio/production-authoring/ui/LineAuthoringContext";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";

const BranchAction = ({
	path,
	branch,
	interaction,
	thisItemLabel,
	onChangeFn,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
	readonly branch: InteractionParticipant;
	readonly interaction: ProductionDraft.Interaction;
	readonly thisItemLabel?: string;
	readonly onChangeFn: (value: ProductionDraft.InteractionBranch | undefined) => void;
}) => {
	const authoring = useLineAuthoring();
	const value = interaction[branch];
	const branchAuthoring = useMemo(
		() => ({
			...authoring,
			interaction: {
				rule: interaction,
				branch,
			},
			selection: {
				...authoring.selection,
				outcomeIndex:
					authoring.selection.interactionBranch === branch
						? authoring.selection.outcomeIndex
						: undefined,
				outcomeSetIndex:
					authoring.selection.interactionBranch === branch
						? authoring.selection.outcomeSetIndex
						: undefined,
				outcomeRollIndex:
					authoring.selection.interactionBranch === branch
						? authoring.selection.outcomeRollIndex
						: undefined,
			},
		}),
		[
			authoring,
			interaction,
			branch,
		],
	);
	const { issues } = useFormValidation(path);
	const dragged = branch === "dragged";
	return (
		<StudioRootCard
			dataUi="StudioInteractionBranch"
			data-branch={branch}
		>
			<FormSectionDivider
				title={dragged ? "Dragged Item" : "Target Item"}
				afterTitle={
					thisItemLabel === undefined ? undefined : (
						<span
							className="block truncate text-sm text-subtle"
							title={thisItemLabel}
						>
							{thisItemLabel}
						</span>
					)
				}
			/>
			<LineAuthoringContext value={branchAuthoring}>
				{value === undefined ? null : (
					<ConditionControl
						label="Available"
						optional
						value={value.available}
						error={readStudioFormValidationErrorFn(issues, "available")}
						description="Require this Condition with this participant as Self. A failed Condition rejects the whole interaction."
						onChangeFn={(available) =>
							onChangeFn({
								...value,
								available,
							})
						}
					/>
				)}
				<OutcomeControl
					path={path}
					optional
					value={value}
					initialOpen={authoring.selection.interactionBranch === branch}
					onChangeFn={(plan) =>
						onChangeFn(
							plan === undefined
								? undefined
								: {
										...plan,
										available: value?.available,
									},
						)
					}
				/>
			</LineAuthoringContext>
		</StudioRootCard>
	);
};

/** Each participant owns one action and executes it with its exact Self. */
export const InteractionField = ({
	path,
	interaction,
	onChangeFn,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
	readonly interaction: ProductionDraft.Interaction;
	readonly onChangeFn: (interaction: ProductionDraft.Interaction) => void;
}) => {
	const { issues } = useFormValidation(path);
	const { value: item } = useFormSession();
	const itemTitle = item.title.trim();
	const thisItemLabel = itemTitle ? `This Item · ${itemTitle}` : "This Item";
	const selfBranch = interaction.on === "apply" ? "dragged" : "receiver";
	return (
		<div
			className="grid gap-4"
			data-ui="InteractionField"
		>
			<StudioRootCard dataUi="StudioFormCard">
				<SelectorControl
					label={interaction.on === "apply" ? "Apply to" : "Receive from"}
					value={interaction.selector}
					error={readStudioFormValidationErrorFn(issues, "selector")}
					onChangeFn={(selector) =>
						onChangeFn({
							...interaction,
							selector,
						})
					}
				/>
			</StudioRootCard>
			{(
				[
					"dragged",
					"receiver",
				] as const
			).map((branch) => (
				<BranchAction
					key={branch}
					path={[
						...path,
						branch,
					]}
					branch={branch}
					thisItemLabel={branch === selfBranch ? thisItemLabel : undefined}
					interaction={interaction}
					onChangeFn={(value) => {
						const { [branch]: _, ...rest } = interaction;
						onChangeFn(
							value === undefined
								? rest
								: {
										...rest,
										[branch]: value,
									},
						);
					}}
				/>
			))}
		</div>
	);
};
