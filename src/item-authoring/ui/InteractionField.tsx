import { useMemo } from "react";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { ImmediateActionControl } from "~/production-authoring/ui/ImmediateActionControl";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";

const BranchAction = ({
	branch,
	interaction,
	thisItemLabel,
	onChangeFn,
}: {
	readonly branch: InteractionSchema.Participant;
	readonly interaction: ProductionDraft.Interaction;
	readonly thisItemLabel?: string;
	readonly onChangeFn: (value: ProductionDraft.ImmediateAction | undefined) => void;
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
					Array.isArray(value) || authoring.selection.interactionBranch === branch
						? authoring.selection.outcomeIndex
						: undefined,
			},
		}),
		[
			authoring,
			interaction,
			branch,
			value,
		],
	);
	const dragged = branch === "dragged";
	return (
		<StudioFormCard>
			<StudioFormSectionDivider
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
				<ImmediateActionControl
					label={dragged ? "Dragged action" : "Target action"}
					openAction={dragged ? "open dragged action" : "open target action"}
					outcomesDescription="Run this participant's Outcomes in order."
					availableDescription="Require this Condition with this participant as Self. A failed Condition rejects the whole interaction."
					lineName="interaction.line"
					emptyPoolRejects
					value={value}
					initialOutcomeIndex={branchAuthoring.selection.outcomeIndex}
					onChangeFn={onChangeFn}
				/>
			</LineAuthoringContext>
		</StudioFormCard>
	);
};

/** Each participant owns one action and executes it with its exact Self. */
export const InteractionField = ({
	interaction,
	onChangeFn,
}: {
	readonly interaction: ProductionDraft.Interaction;
	readonly onChangeFn: (interaction: ProductionDraft.Interaction) => void;
}) => {
	const issues = useFormValidationIssues(interaction);
	const { selfItem } = useLineAuthoring();
	const itemTitle = selfItem?.title.trim();
	const thisItemLabel = itemTitle ? `This Item · ${itemTitle}` : "This Item";
	const selfBranch = interaction.on === "apply" ? "dragged" : "receiver";
	return (
		<div
			className="grid gap-4"
			data-ui="InteractionField"
		>
			<StudioFormCard>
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
				<ConditionControl
					label="Available"
					optional
					value={interaction.available}
					error={readStudioFormValidationErrorFn(issues, "available")}
					description="Allow this entire interaction when the selected Condition passes with the rule's author as Self. A failed Condition rejects the selected interaction."
					onChangeFn={(available) =>
						onChangeFn({
							...interaction,
							available,
						})
					}
				/>
			</StudioFormCard>
			{(
				[
					"dragged",
					"receiver",
				] as const
			).map((branch) => (
				<BranchAction
					key={branch}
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
