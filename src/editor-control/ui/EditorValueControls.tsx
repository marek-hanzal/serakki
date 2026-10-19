import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { EditorDurationHint } from "~/editor-control/ui/EditorDurationHint";
import { EditorValueField } from "~/editor-control/ui/EditorValueField";
import { editorInputClassName } from "~/editor-control/constant/EditorInputClassName";
import { SegmentedControl } from "~/ui/ui/SegmentedControl";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";
import { EditorIconButton } from "~/editor-control/ui/EditorIconButton";

interface EditorValueControlProps {
	readonly description?: ReactNode;
	readonly error?: string;
	readonly label: string;
	readonly required?: boolean;
}

interface EditorNamedValueControlProps extends EditorValueControlProps {
	readonly name?: string;
	readonly onBlurFn?: () => void;
}

interface EditorNumericControlProps extends EditorNamedValueControlProps {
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

const EditorNumericControl = ({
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
					className={`${editorInputClassName} min-w-0 flex-1`}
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

export const EditorTextControl = ({
	autoComplete,
	autoFocus,
	description,
	error,
	label,
	name,
	onBlurFn,
	onChangeFn,
	placeholder,
	readOnly,
	required = true,
	value,
}: {
	readonly autoComplete?: string;
	readonly autoFocus?: boolean;
	readonly onChangeFn: (value: string) => void;
	readonly placeholder?: string;
	readonly readOnly?: boolean;
	readonly value: string;
} & EditorNamedValueControlProps) => (
	<EditorValueField
		description={description}
		error={error}
		label={label}
		required={required}
	>
		<input
			type="text"
			autoFocus={autoFocus}
			name={name}
			value={value}
			autoComplete={autoComplete}
			className={editorInputClassName}
			placeholder={placeholder}
			readOnly={readOnly}
			onBlur={onBlurFn}
			onChange={(event) => onChangeFn(event.currentTarget.value)}
			{...readDataUiFn({
				dataUi: "EditorTextControlInput",
				state: {
					invalid: error !== undefined,
				},
			})}
		/>
	</EditorValueField>
);

export const EditorTextAreaControl = ({
	description,
	error,
	fill = false,
	label,
	name,
	onBlurFn,
	onChangeFn,
	placeholder,
	required = true,
	resizable = true,
	rows = 4,
	value,
}: {
	readonly fill?: boolean;
	readonly onChangeFn: (value: string) => void;
	readonly placeholder?: string;
	readonly resizable?: boolean;
	readonly rows?: number;
	readonly value: string;
} & EditorNamedValueControlProps) => (
	<EditorValueField
		description={description}
		error={error}
		fill={fill}
		label={label}
		required={required}
	>
		<textarea
			name={name}
			value={value}
			className={`${editorInputClassName} ${fill ? "h-full" : ""} resize-none data-[ui-resizable=true]:resize-y leading-6`}
			placeholder={placeholder}
			rows={rows}
			onBlur={onBlurFn}
			onChange={(event) => onChangeFn(event.currentTarget.value)}
			{...readDataUiFn({
				dataUi: "EditorTextAreaControlInput",
				state: {
					invalid: error !== undefined,
					resizable: resizable && !fill,
				},
			})}
		/>
	</EditorValueField>
);

export const EditorNumberControl = ({
	step = 1,
	...props
}: {
	readonly clearLabel?: string;
	readonly disabled?: boolean;
	readonly trailing?: ReactNode;
	readonly labelVisible?: boolean;
	readonly max?: number;
	readonly min?: number;
	readonly onChangeFn: (value: number) => void;
	readonly step?: number;
	readonly value: number;
} & EditorNamedValueControlProps) => (
	<EditorNumericControl
		{...props}
		step={step}
	/>
);

export const EditorSecondsControl = ({
	step = 0.001,
	...props
}: {
	readonly clearLabel?: string;
	readonly disabled?: boolean;
	readonly max?: number;
	readonly min?: number;
	readonly step?: number;
	readonly onChangeFn: (value: number) => void;
	readonly value: number;
} & EditorNamedValueControlProps) => (
	<EditorNumericControl
		{...props}
		step={step}
	>
		<EditorDurationHint seconds={Number.isNaN(props.value) ? undefined : props.value} />
	</EditorNumericControl>
);

export const EditorChoiceControl = <Value extends string>({
	description,
	disabled = false,
	error,
	label,
	labelVisible = true,
	onChangeFn,
	options,
	required = true,
	value,
}: {
	readonly disabled?: boolean;
	readonly labelVisible?: boolean;
	readonly onChangeFn: (value: Value) => void;
	readonly options: ReadonlyArray<{
		readonly icon?: ReactNode;
		readonly description?: ReactNode;
		readonly disabled?: boolean;
		readonly label: string;
		readonly menuOptions?: readonly ActionMenuOption[];
		readonly value: Value;
	}>;
	readonly value: Value | undefined;
} & EditorValueControlProps) => (
	<EditorValueField
		as="fieldset"
		dataUi="EditorChoiceControl"
		description={description}
		error={error}
		label={label}
		labelVisible={labelVisible}
		required={required}
	>
		<SegmentedControl
			dataUi="EditorChoiceControlOptions"
			disabled={disabled}
			invalid={error !== undefined}
			onChangeFn={onChangeFn}
			optionDataUi="EditorChoiceControlOption"
			options={options}
			value={value}
		/>
	</EditorValueField>
);
