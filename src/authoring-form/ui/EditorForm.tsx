import type { ReactNode } from "react";
import { createFormHook } from "@tanstack/react-form";
import type { LucideIcon } from "lucide-react";
import { EditorBooleanToggleBadge } from "~/editor-control/ui/EditorBooleanToggleBadge";
import { EditorFormContexts } from "~/editor-control/ui/EditorFormContexts";
import { EditorChoiceControl } from "~/editor-control/ui/EditorChoiceControl";
import { EditorNumberControl } from "~/editor-control/ui/EditorNumberControl";
import { EditorSecondsControl } from "~/editor-control/ui/EditorSecondsControl";
import { EditorTextAreaControl } from "~/editor-control/ui/EditorTextAreaControl";
import { EditorTextControl } from "~/editor-control/ui/EditorTextControl";
import { readEditorFieldErrorFn } from "~/editor-control/fn/readEditorFieldErrorFn";
import { EditorItemAutocompleteField } from "~/authoring-form/ui/EditorItemAutocompleteField";
import { ResourceAutocompleteField } from "~/authoring-form/ui/ResourceAutocompleteField";

interface EditorTextFieldProps {
	readonly autoComplete?: string;
	readonly description?: ReactNode;
	readonly label: string;
	readonly placeholder?: string;
	readonly readOnly?: boolean;
}

const EditorTextField = ({
	autoComplete = "off",
	description,
	label,
	placeholder,
	readOnly = false,
}: EditorTextFieldProps) => {
	const field = EditorFormContexts.useFieldContext<string>();
	const error = readEditorFieldErrorFn(field.state.meta.errors);
	return (
		<EditorTextControl
			autoComplete={autoComplete}
			description={description}
			error={error}
			label={label}
			name={field.name}
			onBlurFn={field.handleBlur}
			onChangeFn={field.handleChange}
			placeholder={placeholder}
			readOnly={readOnly}
			value={field.state.value}
		/>
	);
};

interface EditorTextAreaFieldProps {
	readonly description?: ReactNode;
	readonly fill?: boolean;
	readonly label: string;
	readonly optional?: boolean;
	readonly placeholder?: string;
	readonly resizable?: boolean;
	readonly rows?: number;
}

const EditorTextAreaField = ({
	description,
	fill = false,
	label,
	optional = false,
	placeholder,
	resizable = true,
	rows = 4,
}: EditorTextAreaFieldProps) => {
	const field = EditorFormContexts.useFieldContext<string>();
	const error = readEditorFieldErrorFn(field.state.meta.errors);
	return (
		<EditorTextAreaControl
			description={description}
			error={error}
			fill={fill}
			label={label}
			name={field.name}
			onBlurFn={field.handleBlur}
			onChangeFn={field.handleChange}
			placeholder={placeholder}
			required={!optional}
			resizable={resizable}
			rows={rows}
			value={field.state.value}
		/>
	);
};

interface EditorNumberFieldProps {
	readonly description?: ReactNode;
	readonly disabled?: boolean;
	readonly label: string;
	readonly labelVisible?: boolean;
	readonly max?: number;
	readonly min?: number;
	readonly optional?: boolean;
	readonly step?: number;
}

const EditorNumberField = ({
	description,
	disabled = false,
	label,
	labelVisible = true,
	max,
	min,
	optional = false,
	step = 1,
}: EditorNumberFieldProps) => {
	const field = EditorFormContexts.useFieldContext<number | undefined>();
	const error = readEditorFieldErrorFn(field.state.meta.errors);
	const value = field.state.value;
	return (
		<EditorNumberControl
			description={description}
			disabled={disabled}
			error={error}
			label={label}
			labelVisible={labelVisible}
			max={max}
			min={min}
			name={field.name}
			onBlurFn={field.handleBlur}
			onChangeFn={(nextValue) => {
				const boundedValue =
					max === undefined || Number.isNaN(nextValue)
						? nextValue
						: Math.min(nextValue, max);
				field.handleChange(
					optional && Number.isNaN(boundedValue) ? undefined : boundedValue,
				);
			}}
			required={!optional}
			step={step}
			value={value ?? Number.NaN}
		/>
	);
};

interface EditorSecondsFieldProps {
	readonly clearLabel?: string;
	readonly description?: ReactNode;
	readonly label: string;
	readonly min?: number;
	readonly optional?: boolean;
	readonly step?: number;
}

const EditorSecondsField = ({
	clearLabel,
	description,
	label,
	min = 0,
	optional = false,
	step,
}: EditorSecondsFieldProps) => {
	const field = EditorFormContexts.useFieldContext<number | undefined>();
	const error = readEditorFieldErrorFn(field.state.meta.errors);
	const seconds = (field.state.value ?? Number.NaN) / 1_000;
	return (
		<EditorSecondsControl
			clearLabel={clearLabel}
			description={description}
			error={error}
			label={label}
			min={min}
			name={field.name}
			onBlurFn={field.handleBlur}
			onChangeFn={(nextSeconds) =>
				field.handleChange(
					optional && Number.isNaN(nextSeconds)
						? undefined
						: Math.round(nextSeconds * 1_000),
				)
			}
			step={step}
			required={!optional}
			value={seconds}
		/>
	);
};

interface EditorChoiceFieldProps {
	readonly description?: ReactNode;
	readonly label: string;
	readonly options: ReadonlyArray<{
		readonly label: string;
		readonly value: string;
	}>;
}

const EditorChoiceField = ({ description, label, options }: EditorChoiceFieldProps) => {
	const field = EditorFormContexts.useFieldContext<string>();
	const error = readEditorFieldErrorFn(field.state.meta.errors);
	return (
		<EditorChoiceControl
			description={description}
			error={error}
			label={label}
			onChangeFn={field.handleChange}
			options={options}
			value={field.state.value}
		/>
	);
};

interface EditorBoolToggleProps {
	readonly checkedIcon: LucideIcon;
	readonly description: ReactNode;
	readonly label: string;
	readonly uncheckedIcon: LucideIcon;
}

const EditorBoolToggle = ({
	checkedIcon,
	description,
	label,
	uncheckedIcon,
}: EditorBoolToggleProps) => {
	const field = EditorFormContexts.useFieldContext<boolean>();
	return (
		<EditorBooleanToggleBadge
			checked={field.state.value}
			checkedIcon={checkedIcon}
			description={description}
			label={label}
			onChangeFn={field.handleChange}
			uncheckedIcon={uncheckedIcon}
		/>
	);
};

// Keep the configured form API inferred by TanStack Form. If consumers are extracted
// later, use the library's withForm helper instead of mirroring its generic API by hand.
export const EditorForm = createFormHook({
	fieldComponents: {
		ResourceField: ResourceAutocompleteField,
		BoolToggle: EditorBoolToggle,
		ChoiceField: EditorChoiceField,
		ItemField: EditorItemAutocompleteField,
		NumberField: EditorNumberField,
		SecondsField: EditorSecondsField,
		TextAreaField: EditorTextAreaField,
		TextField: EditorTextField,
	},
	formComponents: {},
	fieldContext: EditorFormContexts.fieldContext,
	formContext: EditorFormContexts.formContext,
});
