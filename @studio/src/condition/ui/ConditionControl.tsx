import type { ReactNode } from "react";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ConditionFields } from "~studio/condition/ui/ConditionFields";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import type { StudioValueControlProps } from "~studio/studio-control/type/StudioValueControlProps";

interface ConditionControlBaseProps {
	readonly label: string;
	readonly description?: ReactNode;
	readonly error?: string;
	readonly field?: StudioValueControlProps["field"];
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
		field,
		onChangeFn,
		initialOpen,
		triggerHidden = false,
		optional = false,
	} = props;
	const { value: item, onConditionChangeFn, onConditionClearFn } = useFormSession();
	const { selection } = useLineAuthoring();
	const index = item.conditions.findIndex(({ uid }) => uid === value);
	const condition = item.conditions[index];
	// Every consumer edits the Item's one registry entry, so the path comes from the registry.
	const validation = useFormValidation(
		index < 0
			? undefined
			: [
					"conditions",
					index,
				],
	);
	return (
		<div
			hidden={triggerHidden}
			data-ui="ConditionControl"
		>
			<StudioValueField
				as="fieldset"
				label={label}
				description={description}
				error={error}
				field={field}
				required={!optional}
			>
				<div className="flex min-w-0 items-center gap-3">
					<div className="min-w-0 flex-1">
						<ConditionFields
							value={condition}
							ownerItem={item}
							ruleSetUid={initialOpen ? selection.ruleSetUid : undefined}
							validationIssues={validation.issues}
							focus={validation.focus}
							initialOpen={initialOpen}
							openLabel={condition === undefined ? "Set up rules" : "View rules"}
							openAction={`edit condition ${label.toLowerCase()}`}
							onChangeFn={(next) => {
								onConditionChangeFn(next);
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
								onConditionClearFn(value);
							}}
						/>
					) : null}
				</div>
			</StudioValueField>
		</div>
	);
};
