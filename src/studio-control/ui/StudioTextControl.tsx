import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~/studio-control/constant/StudioInputClassName";
import type { StudioValueControlProps } from "~/studio-control/type/StudioValueControlProps";

export const StudioTextControl = ({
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
} & StudioValueControlProps.Named) => (
	<StudioValueField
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
			className={StudioInputClassName}
			placeholder={placeholder}
			readOnly={readOnly}
			onBlur={onBlurFn}
			onChange={(event) => onChangeFn(event.currentTarget.value)}
			{...readDataUiFn({
				dataUi: "StudioTextControlInput",
				state: {
					invalid: error !== undefined,
				},
			})}
		/>
	</StudioValueField>
);
