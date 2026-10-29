import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { RollList } from "~/production-authoring/ui/RollList";
import { RulesControl } from "~/production-authoring/ui/RulesControl";

export const RollSetControl = ({
	initialRuleIndex,
	initialWhenIndex,
	index,
	showWeight,
	initialRollIndex,
	initialOutcomeIndex,
	onChangeFn,
	value,
}: {
	readonly index: number;
	readonly showWeight: boolean;
	readonly initialRollIndex?: number;
	readonly initialOutcomeIndex?: number;
	readonly onChangeFn: (set: ProductionDraft.RollSet) => void;
	readonly initialRuleIndex?: number;
	readonly initialWhenIndex?: number;
	readonly value: ProductionDraft.RollSet;
}) => {
	const validationIssues = useFormValidationIssues(value);
	return (
		<section className="grid gap-3">
			{showWeight ? (
				<StudioNumberControl
					description={
						<Markdown>
							How likely this set of results is to be chosen compared with other
							available sets. A Weight of 3 makes it three times as likely as a set
							with Weight 1. Only one set is chosen.
						</Markdown>
					}
					error={readStudioFormValidationErrorFn(validationIssues, "weight")}
					label="Set weight"
					value={value.weight}
					min={1}
					onChangeFn={(weight) =>
						onChangeFn({
							...value,
							weight,
						})
					}
				/>
			) : null}
			<RulesControl
				initialRuleIndex={initialRollIndex === undefined ? initialRuleIndex : undefined}
				initialWhenIndex={initialRollIndex === undefined ? initialWhenIndex : undefined}
				rules={value.rules}
				showBranchEnd={false}
				label="Set rules"
				description={
					<Markdown>
						Choose the conditions that allow this set of results to be chosen. If no set
						is available, this action has no extra results.
					</Markdown>
				}
				allowedTypes={[
					"enable",
					"disable",
				]}
				onChangeFn={(rules) =>
					onChangeFn({
						...value,
						rules,
					})
				}
			/>
			<RollList
				index={index}
				initialRuleIndex={initialRuleIndex}
				initialWhenIndex={initialWhenIndex}
				initialRollIndex={initialRollIndex}
				initialOutcomeIndex={initialOutcomeIndex}
				value={value}
				onChangeFn={onChangeFn}
			/>
		</section>
	);
};
