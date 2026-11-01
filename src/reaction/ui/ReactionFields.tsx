import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { LineReferencesControl } from "~/production-authoring/ui/LineReferencesControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";

/** References read the surrounding owner draft, including unsaved Conditions and Lines. */
export const ReactionFields = ({
	value,
	lines,
	initialLineUid,
	validationIssues,
	onChangeFn,
}: {
	readonly value: ReactionSchema.Type;
	readonly lines: readonly ProductionDraft.Line[];
	readonly initialLineUid?: string;
	readonly validationIssues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: ReactionSchema.Type) => void;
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
		<LineReferencesControl
			key={initialLineUid}
			initialLineUid={initialLineUid}
			value={value.lines}
			lines={lines}
			error={readStudioFormValidationErrorFn(validationIssues, "lines")}
			onChangeFn={(references) =>
				onChangeFn({
					...value,
					lines: references,
				})
			}
		/>
	</div>
);
