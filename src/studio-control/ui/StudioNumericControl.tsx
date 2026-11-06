import type { ReactNode } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~/studio-control/constant/StudioInputClassName";
import { StudioClearButton } from "~/studio-control/ui/StudioClearButton";
import type { StudioValueControlProps } from "~/studio-control/type/StudioValueControlProps";

interface StudioNumericControlProps extends StudioValueControlProps.Named {
	readonly clearLabel?: string;
	readonly children?: ReactNode;
	readonly trailing?: ReactNode;
	readonly disabled?: boolean;
	readonly labelVisible?: boolean;
	readonly max?: number;
	readonly min?: number;
	readonly onClearFn?: () => void;
	readonly onChangeFn: (value: number) => void;
	readonly step: number;
	readonly value: number;
}

export const StudioNumericControl = ({
	clearLabel,
	children,
	trailing,
	description,
	disabled = false,
	error,
	label,
	labelVisible = true,
	max,
	min,
	name,
	onBlurFn,
	onClearFn,
	onChangeFn,
	required = true,
	step,
	value,
}: StudioNumericControlProps) => (
	<StudioValueField
		description={description}
		error={error}
		label={label}
		labelVisible={labelVisible}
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
					max={max}
					min={min}
					step={step}
					onBlur={(event) => {
						const input = event.currentTarget;
						if (input.value === "" && !input.validity.badInput) onClearFn?.();
						onBlurFn?.();
					}}
					onChange={(event) => onChangeFn(event.currentTarget.valueAsNumber)}
					{...readDataUiFn({
						dataUi: "StudioNumericControlInput",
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
			{children}
		</div>
	</StudioValueField>
);
