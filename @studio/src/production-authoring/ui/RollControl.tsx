import { Markdown } from "~/primitive/ui/Markdown";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { OutcomeList } from "~studio/production-authoring/ui/OutcomeList";

/** Composes controlled Roll values and Outcomes without owning a panel host or draft. */
export const RollControl = ({
	initialOutcomeIndex,
	onChangeFn,
	value: roll,
}: {
	readonly initialOutcomeIndex?: number;
	readonly onChangeFn: (roll: ProductionDraft.Roll) => void;
	readonly value: ProductionDraft.Roll;
}) => {
	const validationIssues = useFormValidationIssues(roll);

	return (
		<div
			className="grid gap-4"
			data-ui="StudioRollFields"
		>
			<StudioNumberControl
				error={readStudioFormValidationErrorFn(validationIssues, "chance")}
				description={
					<Markdown>
						{
							"How likely this group of results is to happen, in whole percentages. **0%** always skips it; **100%** always passes the chance check. The whole group shares one check, but each result can still be skipped by its own Enable or Disable Condition."
						}
					</Markdown>
				}
				label="Chance (%)"
				value={roll.chance}
				min={0}
				max={100}
				onChangeFn={(chance) =>
					onChangeFn({
						...roll,
						chance,
					})
				}
			/>
			<OutcomeList
				value={roll.outcome}
				initialOutcomeIndex={initialOutcomeIndex}
				onChangeFn={(outcome) =>
					onChangeFn({
						...roll,
						outcome,
					})
				}
			/>
		</div>
	);
};
