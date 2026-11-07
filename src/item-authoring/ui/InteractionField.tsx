import { useMemo } from "react";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";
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
	readonly onChangeFn: (value: ProductionDraft.DirectOutcomePlan | undefined) => void;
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
			allowsLockOutcome: false,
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
	const issues = useFormValidationIssues(value);
	const dragged = branch === "dragged";
	return (
		<StudioRootCard
			dataUi="StudioInteractionBranch"
			data-branch={branch}
		>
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
