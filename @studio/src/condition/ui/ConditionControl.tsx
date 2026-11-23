import type { ReactNode } from "react";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ConditionFields } from "~studio/condition/ui/ConditionFields";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";

interface ConditionControlBaseProps {
	readonly label: string;
	readonly description?: ReactNode;
	readonly error?: string;
	readonly onBlurFn?: () => void;
	readonly initialOpen?: boolean;
	readonly triggerHidden?: boolean;
}

type ConditionControlProps = ConditionControlBaseProps &
	(
		| {
				readonly optional?: false;
				readonly value: IdSchema.Type;
				readonly onChangeFn: (conditionUid: IdSchema.Type) => void;
		  }
		| {
				readonly optional: true;
				readonly value: IdSchema.Type | undefined;
				readonly onChangeFn: (conditionUid: IdSchema.Type | undefined) => void;
		  }
	);

/**
 * A consumer edits its one condition directly in the Rules panel. The first Rule on an empty field
 * creates and binds a Condition; editing keeps the exact UID, so every reference sees the change
 * and no copy is ever created. The Item FormProvider owns registry writes.
 */
export const ConditionControl = (props: ConditionControlProps) => {
	const {
		label,
		description,
		value,
		error,
		onBlurFn,
		onChangeFn,
		initialOpen,
		triggerHidden = false,
		optional = false,
	} = props;
	const {
		definitions: { conditions },
		selfItem,
		onConditionChangeFn,
		onConditionClearFn,
		selection,
		submission,
	} = useLineAuthoring();
	const condition = conditions.find(({ uid }) => uid === value);
	const validationIssues = useFormValidationIssues(condition);
	const submittedIssues = useFormValidationIssues(condition, submission.issues);
	return (
		<div
			hidden={triggerHidden}
			onBlur={onBlurFn}
			data-ui="ConditionControl"
		>
			<StudioValueField
				as="fieldset"
				label={label}
				description={description}
				error={error}
				required={!optional}
			>
				<div className="flex min-w-0 items-center gap-3">
					<div className="min-w-0 flex-1">
						<ConditionFields
							value={condition}
							ownerItem={selfItem}
							ruleSetUid={initialOpen ? selection.ruleSetUid : undefined}
							validationIssues={validationIssues}
							submittedIssues={submittedIssues}
							initialOpen={initialOpen}
							openLabel={condition === undefined ? "Set up rules" : "View rules"}
							openAction={`edit condition ${label.toLowerCase()}`}
							onChangeFn={(next) => {
								onConditionChangeFn?.(next);
								if (next.uid !== value) onChangeFn(next.uid);
							}}
						/>
					</div>
					{optional && value !== undefined ? (
						<StudioClearButton
							data-action={`clear condition ${label.toLowerCase()}`}
							onClick={() => {
								if (!props.optional) return;
								props.onChangeFn(undefined);
								onConditionClearFn?.(value);
							}}
						/>
					) : null}
				</div>
			</StudioValueField>
		</div>
	);
};
