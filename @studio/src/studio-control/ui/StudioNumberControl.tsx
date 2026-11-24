import type { ReactNode } from "react";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import type { StudioValueControlProps } from "~studio/studio-control/type/StudioValueControlProps";
import { readFieldMetaFn } from "~studio/studio-control/fn/readFieldMetaFn";

interface StudioNumberControlProps extends StudioValueControlProps.Named {
	readonly clearLabel?: string;
	readonly trailing?: ReactNode;
	readonly disabled?: boolean;
	/** Overrides the field's upper bound only where the UI must differ. */
	readonly max?: number;
	/** Overrides the field's lower bound only where the UI must differ. */
	readonly min?: number;
	readonly onClearFn?: () => void;
	readonly onChangeFn: (value: number) => void;
	readonly step?: number;
	readonly value: number;
}

/** Native number stepping stays within the field's schema bounds unless the caller overrides them. */
export const StudioNumberControl = ({
	clearLabel,
	trailing,
	description,
	disabled = false,
	error,
	field,
	label,
	max,
	min,
	name,
	onClearFn,
	onChangeFn,
	required = true,
	step,
	value,
}: StudioNumberControlProps) => {
	const meta = field === undefined ? undefined : readFieldMetaFn(field);
	const inputStep = step ?? meta?.step ?? 1;
	// Native bounds are inclusive, so an excluded decimal bound starts one step inside.
	const fieldMin =
		meta?.minExclusive === true && meta.min !== undefined ? meta.min + inputStep : meta?.min;
	const fieldMax =
		meta?.maxExclusive === true && meta.max !== undefined ? meta.max - inputStep : meta?.max;
	return (
		<StudioValueField
			description={description ?? meta?.description}
			error={error}
			label={label}
			required={required}
		>
			<div className="grid min-w-0 gap-1.5">
				<div className="flex min-w-0 items-center gap-2">
					<input
						type="number"
						disabled={disabled}
						name={name}
						value={Number.isNaN(value) ? "" : value}
						className={`${StudioInputClassName} min-w-0 flex-1`}
						max={max ?? fieldMax}
						min={min ?? fieldMin}
						step={inputStep}
						onBlur={(event) => {
							const input = event.currentTarget;
							if (input.value === "" && !input.validity.badInput) onClearFn?.();
						}}
						onChange={(event) => onChangeFn(event.currentTarget.valueAsNumber)}
						{...readDataUiFn({
							dataUi: "StudioNumberControlInput",
							state: {
								invalid: error !== undefined,
							},
						})}
					/>
					{clearLabel === undefined ? null : (
						<StudioClearButton
							data-action={`clear ${label.toLowerCase()}`}
							title={clearLabel}
							disabled={disabled || (Number.isNaN(value) && onClearFn === undefined)}
							onClick={(event) => {
								event.preventDefault();
								if (onClearFn === undefined) onChangeFn(Number.NaN);
								else onClearFn();
							}}
						/>
					)}
					{trailing === undefined ? null : <span className="shrink-0">{trailing}</span>}
				</div>
			</div>
		</StudioValueField>
	);
};
