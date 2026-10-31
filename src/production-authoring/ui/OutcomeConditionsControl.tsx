import type { ReactNode } from "react";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";
import type { OutcomeConditionsSchema } from "~/outcome/schema/OutcomeConditionsSchema";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";

const labels = {
	enable: "Enable",
	disable: "Disable",
} as const;

/** The same explicit permission/veto fields author both a set and an individual outcome. */
export const OutcomeConditionsControl = ({
	value,
	description,
	validationIssues,
	onChangeFn,
}: {
	readonly value: OutcomeConditionsSchema.Type;
	readonly description: ReactNode;
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (conditions: OutcomeConditionsSchema.Type) => void;
}) => (
	<section
		className="grid gap-3"
		data-ui="OutcomeConditionsControl"
	>
		<StudioFormSectionDivider
			title="Conditions"
			variant="secondary"
			description={description}
		/>
		<div className="grid grid-cols-2 items-start gap-4">
			{OutcomeConditionFields.map((field) => (
				<ConditionControl
					key={field}
					label={labels[field]}
					value={value[field]}
					error={readStudioFormValidationErrorFn(validationIssues, field)}
					onChangeFn={(conditionUid) =>
						onChangeFn({
							enable: value.enable,
							disable: value.disable,
							[field]: conditionUid,
						})
					}
				/>
			))}
		</div>
	</section>
);
