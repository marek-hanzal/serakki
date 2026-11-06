import { ConditionControl } from "~/condition/ui/ConditionControl";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioClearButton } from "~/studio-control/ui/StudioClearButton";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { WeightedLinesControl } from "~/production-authoring/ui/WeightedLinesControl";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";

const BranchLines = ({
	branch,
	thisItemLabel,
	value,
	error,
	onChangeFn,
}: {
	readonly branch: "dragged" | "receiver";
	readonly thisItemLabel?: string;
	readonly value?: ProductionDraft.WeightedLine[];
	readonly error?: string;
	readonly onChangeFn: (value: ProductionDraft.WeightedLine[] | undefined) => void;
}) => {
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
			<div className="grid min-w-0 grid-cols-[1fr_auto] items-start gap-2">
				<WeightedLinesControl
					label={dragged ? "Dragged Lines" : "Target Lines"}
					name="interaction.line"
					value={value}
					error={error}
					onChangeFn={(lines) => onChangeFn(lines.length === 0 ? undefined : lines)}
				/>
				{value?.length === 0 ? (
					<StudioClearButton
						data-action={
							dragged ? "clear empty dragged lines" : "clear empty target lines"
						}
						title="Clear empty branch"
						onClick={() => onChangeFn(undefined)}
					/>
				) : null}
			</div>
		</StudioFormCard>
	);
};

/** Each participant branch owns its weighted recipes and evaluates them with its exact Self. */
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
				<BranchLines
					key={branch}
					branch={branch}
					thisItemLabel={branch === selfBranch ? thisItemLabel : undefined}
					value={interaction[branch]}
					error={readStudioFormValidationErrorFn(issues, branch)}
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
