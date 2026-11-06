import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { WeightedLinesControl } from "~/production-authoring/ui/WeightedLinesControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";

/** Edits the trigger and its owned recipes within the surrounding draft. */
export const ReactionFields = ({
	value,
	validationIssues,
	onChangeFn,
}: {
	readonly value: ProductionDraft.Reaction;
	readonly validationIssues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: ProductionDraft.Reaction) => void;
}) => (
	<div
		className="grid min-w-0 gap-4"
		data-ui="ReactionFields"
	>
		<StudioFormCard>
			<StudioTextControl
				label="Name"
				name={`reaction-${value.uid}-title`}
				value={value.title}
				clearLabel="Clear"
				description="A name that explains this response, such as Open when the lever is pulled."
				error={readStudioFormValidationErrorFn(validationIssues, "title")}
				onChangeFn={(title) =>
					onChangeFn({
						...value,
						title,
					})
				}
			/>
			<ConditionControl
				label="Condition"
				value={value.conditionUid}
				description="While true, the Reaction waits for one Line to succeed. Missing inputs, unavailable Lines or blocked Outcomes keep it waiting. After success, it needs to observe false before it can run again."
				error={readStudioFormValidationErrorFn(validationIssues, "conditionUid")}
				onChangeFn={(conditionUid) =>
					onChangeFn({
						...value,
						conditionUid,
					})
				}
			/>
		</StudioFormCard>
		<WeightedLinesControl
			value={value.lines}
			error={readStudioFormValidationErrorFn(validationIssues, "lines")}
			onChangeFn={(lines) =>
				onChangeFn({
					...value,
					lines,
				})
			}
		/>
	</div>
);
