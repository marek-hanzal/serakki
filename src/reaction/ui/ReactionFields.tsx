import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { ImmediateActionControl } from "~/production-authoring/ui/ImmediateActionControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";

/** Edits the trigger and its owned recipes within the surrounding draft. */
export const ReactionFields = ({
	value,
	validationIssues,
	initialOutcomeIndex,
	onChangeFn,
}: {
	readonly value: ProductionDraft.Reaction;
	readonly validationIssues: readonly StudioFormValidationIssue[];
	readonly initialOutcomeIndex?: number;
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
				description="While true, the Reaction retries until its action succeeds or has no effect. After that, this Condition must turn false before the Reaction can run again."
				error={readStudioFormValidationErrorFn(validationIssues, "conditionUid")}
				onChangeFn={(conditionUid) =>
					onChangeFn({
						...value,
						conditionUid,
					})
				}
			/>
		</StudioFormCard>
		<ImmediateActionControl
			label="Action"
			openAction="open reaction action"
			outcomesDescription="Run Outcomes in order."
			availableDescription="The Reaction waits while this Condition is false."
			value={value.type === "sequence" ? value : value.lines}
			initialOutcomeIndex={initialOutcomeIndex}
			error={
				value.type !== "sequence" &&
				value.lines.length === 0 &&
				readStudioFormValidationErrorFn(validationIssues, "lines") !== undefined
					? "Add a Line or an Outcome."
					: undefined
			}
			directOwnerIsSelf
			onChangeFn={(action) =>
				onChangeFn({
					uid: value.uid,
					title: value.title,
					conditionUid: value.conditionUid,
					...(Array.isArray(action) || action === undefined
						? {
								lines: action ?? [],
							}
						: action),
				})
			}
		/>
	</div>
);
