import { useMemo } from "react";
import { Sparkles, Workflow } from "lucide-react";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { LineAuthoringContext } from "./LineAuthoringContext";
import { OutcomeList } from "./OutcomeList";
import { useLineAuthoring } from "./useLineAuthoring";
import { WeightedLinesControl } from "./WeightedLinesControl";

/** Both Lifetime editors bind the same action and use the ordinary Outcome and Line panels. */
export const LifetimeActionControl = ({
	value,
	onChangeFn,
}: {
	readonly value: ProductionDraft.Lifetime;
	readonly onChangeFn: (value: ProductionDraft.Lifetime) => void;
}) => {
	const authoring = useLineAuthoring();
	const issues = useFormValidationIssues(value);
	const directAuthoring = useMemo(
		() => ({
			...authoring,
			ownerIsSelf: true,
		}),
		[
			authoring,
		],
	);
	return (
		<>
			<StudioFormCard>
				<StudioChoiceControl
					label="On expiry"
					value={value.type ?? "lines"}
					description="Outcomes run in order. Lines can require inputs or choose a recipe by weight. Changing this choice clears the current action in this draft."
					options={[
						{
							value: "sequence",
							label: "Outcomes",
							icon: Sparkles,
						},
						{
							value: "lines",
							label: "Lines",
							icon: Workflow,
						},
					]}
					onChangeFn={(type) => {
						if (type === (value.type ?? "lines")) return;
						onChangeFn(
							type === "sequence"
								? {
										type,
										durationMs: value.durationMs,
										outcome: [],
									}
								: {
										durationMs: value.durationMs,
										lines: [],
									},
						);
					}}
				/>
			</StudioFormCard>
			{value.type !== "sequence" ? (
				<WeightedLinesControl
					value={value.lines}
					error={readStudioFormValidationErrorFn(issues, "lines")}
					onChangeFn={(lines) =>
						onChangeFn({
							...value,
							lines,
						})
					}
				/>
			) : (
				<LineAuthoringContext value={directAuthoring}>
					<StudioFormCard>
						<ConditionControl
							label="Available"
							optional
							value={value.available}
							error={readStudioFormValidationErrorFn(issues, "available")}
							description="Run the Outcomes only when this Condition passes at expiry."
							onChangeFn={(available) =>
								onChangeFn({
									...value,
									available,
								})
							}
						/>
						<OutcomeList
							allowLock={false}
							value={value.outcome}
							initialOutcomeIndex={authoring.selection.outcomeIndex}
							onChangeFn={(outcome) =>
								onChangeFn({
									...value,
									outcome,
								})
							}
						/>
					</StudioFormCard>
				</LineAuthoringContext>
			)}
		</>
	);
};
