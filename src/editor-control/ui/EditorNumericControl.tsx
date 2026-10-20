import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { EditorValueField } from "~/editor-control/ui/EditorValueField";
import { EditorInputClassName } from "~/editor-control/constant/EditorInputClassName";
import { EditorIconButton } from "~/editor-control/ui/EditorIconButton";
import type { EditorValueControlProps } from "~/editor-control/type/EditorValueControlProps";

interface EditorNumericControlProps extends EditorValueControlProps.Named {
	readonly clearLabel?: string;
	readonly children?: ReactNode;
	readonly trailing?: ReactNode;
	readonly disabled?: boolean;
	readonly labelVisible?: boolean;
	readonly max?: number;
	readonly min?: number;
	readonly onChangeFn: (value: number) => void;
	readonly step: number;
	readonly value: number;
}

export const EditorNumericControl = ({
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
	onChangeFn,
	required = true,
	step,
	value,
}: EditorNumericControlProps) => (
	<EditorValueField
		description={description}
		error={error}
		label={label}
		labelVisible={labelVisible}
		required={required}
	>
		<div className="grid min-w-0 gap-1.5">
			<div className="flex min-w-0 items-center gap-3">
				<input
					type="number"
					disabled={disabled}
					name={name}
					value={Number.isNaN(value) ? "" : value}
					className={`${EditorInputClassName} min-w-0 flex-1`}
					max={max}
					min={min}
					step={step}
					onBlur={onBlurFn}
					onChange={(event) => onChangeFn(event.currentTarget.valueAsNumber)}
					{...readDataUiFn({
						dataUi: "EditorNumericControlInput",
						state: {
							invalid: error !== undefined,
						},
					})}
				/>
				{clearLabel === undefined ? null : (
					<EditorIconButton
						data-action={`clear ${label.toLowerCase()}`}
						title={clearLabel}
						disabled={disabled || Number.isNaN(value)}
						onClick={(event) => {
							event.preventDefault();
							onChangeFn(Number.NaN);
						}}
					>
						<Trash2 className="size-4" />
					</EditorIconButton>
				)}
				{trailing === undefined ? null : <span className="shrink-0">{trailing}</span>}
			</div>
			{children}
		</div>
	</EditorValueField>
);
