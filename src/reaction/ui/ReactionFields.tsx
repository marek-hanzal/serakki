import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { useMemo } from "react";
import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";

/** The trigger, optional gate and ordered Outcomes share the owning Item or Space draft. */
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
}) => {
	const authoring = useLineAuthoring();
	const planError = readStudioFormValidationErrorFn(validationIssues, "type");
	const directAuthoring = useMemo(
		() => ({
			...authoring,
			ownerIsSelf: true,
			allowsLockOutcome: false,
		}),
		[
			authoring,
		],
	);
	return (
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
			<StudioFormCard>
				<ConditionControl
					label="Available"
					optional
					value={value.available}
					description="The Reaction waits while this Condition is false."
					error={readStudioFormValidationErrorFn(validationIssues, "available")}
					onChangeFn={(available) =>
						onChangeFn({
							...value,
							available,
						})
					}
				/>
			</StudioFormCard>
			<LineAuthoringContext value={directAuthoring}>
				<OutcomeControl
					error={planError}
					focusAttempt={
						validationIssues[0]?.path[0] === "type"
							? authoring.submissionAttempts
							: undefined
					}
					value={value.type === undefined ? undefined : value}
					initialOpen={initialOutcomeIndex !== undefined}
					onChangeFn={(plan) =>
						onChangeFn({
							...plan,
							uid: value.uid,
							title: value.title,
							conditionUid: value.conditionUid,
							available: value.available,
						})
					}
				/>
			</LineAuthoringContext>
		</div>
	);
};
