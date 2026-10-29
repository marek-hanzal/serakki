import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { OutcomeList } from "~/production-authoring/ui/OutcomeList";

const readChancePercentFn = (chance: number) => Number((chance * 100).toFixed(6));
const readChanceFn = (chancePercent: number) => chancePercent / 100;

export const RollControl = ({
	initialRuleIndex,
	initialWhenIndex,
	initialOutcomeIndex,
	onChangeFn,
	value: roll,
}: {
	readonly initialOutcomeIndex?: number;
	readonly onChangeFn: (roll: ProductionDraft.Roll) => void;
	readonly initialRuleIndex?: number;
	readonly initialWhenIndex?: number;
	readonly value: ProductionDraft.Roll;
}) => {
	const validationIssues = useFormValidationIssues(roll);

	return (
		<div className="grid gap-4">
			{roll.type === "chance" ? (
				<StudioNumberControl
					error={readStudioFormValidationErrorFn(validationIssues, "chance")}
					description={
						<Markdown>
							{
								"How likely this group of results is to happen. **0%** always skips it; **100%** always passes the chance check. The whole group shares one check, but each result can still be skipped by its own rules."
							}
						</Markdown>
					}
					label="Chance (%)"
					value={readChancePercentFn(roll.chance)}
					min={0}
					max={100}
					step={0.1}
					onChangeFn={(chancePercent) =>
						onChangeFn({
							...roll,
							chance: readChanceFn(chancePercent),
						})
					}
				/>
			) : null}
			<OutcomeList
				initialRuleIndex={initialRuleIndex}
				initialWhenIndex={initialWhenIndex}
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
