import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { RollList } from "~/production-authoring/ui/RollList";
import { OutcomeConditionsControl } from "~/production-authoring/ui/OutcomeConditionsControl";

/** Controlled set fields compose their Rolls; placement and Save belong to the host. */
export const RollSetControl = ({
	showWeight,
	initialRollIndex,
	initialOutcomeIndex,
	onChangeFn,
	value,
}: {
	readonly showWeight: boolean;
	readonly initialRollIndex?: number;
	readonly initialOutcomeIndex?: number;
	readonly onChangeFn: (set: ProductionDraft.RollSet) => void;
	readonly value: ProductionDraft.RollSet;
}) => {
	const validationIssues = useFormValidationIssues(value);
	return (
		<section
			className="grid gap-3"
			data-ui="StudioOutcomeSetFields"
		>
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
			<OutcomeConditionsControl
				value={value}
				validationIssues={validationIssues}
				onChangeFn={(conditions) =>
					onChangeFn({
						...value,
						...conditions,
					})
				}
				description={
					<Markdown>
						{
							"**Enable** must pass and **Disable** must fail for this set to enter weighted selection. Disable wins. If no set qualifies, the action has no extra results.\n\nUse an always-true Condition for Enable and an always-false Condition for Disable when this set needs no extra requirement."
						}
					</Markdown>
				}
			/>
			<RollList
				initialRollIndex={initialRollIndex}
				initialOutcomeIndex={initialOutcomeIndex}
				value={value.roll}
				onChangeFn={(roll) =>
					onChangeFn({
						...value,
						roll,
					})
				}
			/>
		</section>
	);
};
