import { useCallback, useMemo, type ReactNode } from "react";
import { useStore } from "@tanstack/react-form";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import type { StudioSearchOption } from "~/studio-control/type/StudioSearchOption";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { Tooltip } from "~/ui/ui/Tooltip";

interface ConditionControlProps {
	readonly label: string;
	readonly description?: ReactNode;
	readonly value: IdSchema.Type;
	readonly error?: string;
	readonly onBlurFn?: () => void;
	readonly onChangeFn: (conditionUid: IdSchema.Type) => void;
}

/** Selects from the current Item draft; its compiled tooltip describes requirements without editing them. */
export const ConditionControl = ({
	label,
	description,
	value,
	error,
	onBlurFn,
	onChangeFn,
}: ConditionControlProps) => {
	const { form } = useFormSession();
	const ownerItem = useStore(form.store, ({ values }) => values);
	const conditions = ownerItem.conditions;
	const ruleSets = useStore(form.store, ({ values }) => values.ruleSets);
	const options = useMemo(
		() =>
			conditions.map((condition) => ({
				id: condition.uid,
				label: condition.title,
				terms: [
					condition.uid,
					condition.title,
				],
			})),
		[
			conditions,
		],
	);
	const renderConditionOptionFn = useCallback(
		(option: StudioSearchOption) => {
			const title = (
				<span className="block min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
					{option.label}
				</span>
			);
			const condition = conditions.find(({ uid }) => uid === option.id);
			if (condition === undefined) return title;
			return (
				<Tooltip
					placement="right-start"
					contentClassName="z-60 w-128"
					content={
						<div
							className="grid gap-2"
							data-ui="ConditionOptionPreview"
						>
							<p className="text-sm font-semibold text-foreground">
								{condition.title}
							</p>
							<RuleSummary
								ownerItem={ownerItem}
								condition={condition}
								ruleSets={ruleSets}
								wrap
							/>
						</div>
					}
				>
					{title}
				</Tooltip>
			);
		},
		[
			conditions,
			ruleSets,
			ownerItem,
		],
	);
	return (
		<StudioSearchCombobox
			label={label}
			description={description}
			value={value}
			error={error}
			options={options}
			displaySelectedLabel
			required
			clearLabel="Clear"
			emptyLabel="No Conditions found."
			placeholder="Choose a Condition…"
			renderPreviewFn={() => null}
			renderOptionContentFn={renderConditionOptionFn}
			onBlurFn={onBlurFn}
			onChangeFn={onChangeFn}
		/>
	);
};
