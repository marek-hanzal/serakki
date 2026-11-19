import type { ReactNode } from "react";
import { createFormHook } from "@tanstack/react-form";
import { StudioFormContexts } from "~studio/studio-control/ui/StudioFormContexts";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import type { useStudioSelectController } from "~studio/studio-control/ui/useStudioSelectController";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioDurationControl } from "~studio/studio-control/ui/StudioDurationControl";
import { StudioTextAreaControl } from "~studio/studio-control/ui/StudioTextAreaControl";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { readStudioFieldErrorFn } from "~studio/studio-control/fn/readStudioFieldErrorFn";
import { StudioItemAutocompleteField } from "~studio/authoring-form/ui/StudioItemAutocompleteField";
import { ResourceAutocompleteField } from "~studio/authoring-form/ui/ResourceAutocompleteField";

interface StudioTextFieldProps {
	readonly autoComplete?: string;
	readonly description?: ReactNode;
	readonly label: string;
	readonly placeholder?: string;
	readonly readOnly?: boolean;
}

const StudioTextField = ({
	autoComplete = "off",
	description,
	label,
	placeholder,
	readOnly = false,
}: StudioTextFieldProps) => {
	const field = StudioFormContexts.useFieldContext<string>();
	const error = readStudioFieldErrorFn(field.state.meta.errors);
	return (
		<StudioTextControl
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

interface StudioTextAreaFieldProps {
	readonly description?: ReactNode;
	readonly fill?: boolean;
	readonly label: string;
	readonly optional?: boolean;
	readonly placeholder?: string;
	readonly resizable?: boolean;
	readonly rows?: number;
}

const StudioTextAreaField = ({
	description,
	fill = false,
	label,
	optional = false,
	placeholder,
	resizable = true,
	rows = 4,
}: StudioTextAreaFieldProps) => {
	const field = StudioFormContexts.useFieldContext<string>();
	const error = readStudioFieldErrorFn(field.state.meta.errors);
	return (
		<StudioTextAreaControl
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

interface StudioNumberFieldProps {
	readonly description?: ReactNode;
	readonly disabled?: boolean;
	readonly label: string;
	readonly labelVisible?: boolean;
	readonly max?: number;
	readonly min?: number;
	readonly optional?: boolean;
	readonly step?: number;
}

const StudioNumberField = ({
	description,
	disabled = false,
	label,
	labelVisible = true,
	max,
	min,
	optional = false,
	step = 1,
}: StudioNumberFieldProps) => {
	const field = StudioFormContexts.useFieldContext<number | undefined>();
	const error = readStudioFieldErrorFn(field.state.meta.errors);
	const value = field.state.value;
	return (
		<StudioNumberControl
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

interface StudioDurationFieldProps {
	readonly clearLabel?: string;
	readonly description?: ReactNode;
	readonly label: string;
	readonly min?: number;
	readonly step?: number;
}

const StudioDurationField = ({
	clearLabel,
	description,
	label,
	min = 0,
	step,
}: StudioDurationFieldProps) => {
	const field = StudioFormContexts.useFieldContext<number>();
	const error = readStudioFieldErrorFn(field.state.meta.errors);
	return (
		<StudioDurationControl
			clearLabel={clearLabel}
			description={description}
			error={error}
			label={label}
			min={min}
			name={field.name}
			onBlurFn={field.handleBlur}
			onChangeFn={field.handleChange}
			step={step}
			value={field.state.value}
		/>
	);
};

interface StudioChoiceFieldProps {
	readonly description?: ReactNode;
	readonly label: string;
	readonly options: ReadonlyArray<useStudioSelectController.Option<string>>;
}

const StudioChoiceField = ({ description, label, options }: StudioChoiceFieldProps) => {
	const field = StudioFormContexts.useFieldContext<string>();
	const error = readStudioFieldErrorFn(field.state.meta.errors);
	return (
		<StudioChoiceControl
			description={description}
			error={error}
			label={label}
			onChangeFn={field.handleChange}
			options={options}
			value={field.state.value}
		/>
	);
};

// Keep the configured form API inferred by TanStack Form. If consumers are extracted
// later, use the library's withForm helper instead of mirroring its generic API by hand.
export const StudioForm = createFormHook({
	fieldComponents: {
		ResourceField: ResourceAutocompleteField,
		ChoiceField: StudioChoiceField,
		ItemField: StudioItemAutocompleteField,
		NumberField: StudioNumberField,
		DurationField: StudioDurationField,
		TextAreaField: StudioTextAreaField,
		TextField: StudioTextField,
	},
	formComponents: {},
	fieldContext: StudioFormContexts.fieldContext,
	formContext: StudioFormContexts.formContext,
});
