import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { EditorValueField } from "~/editor-control/ui/EditorValueField";
import { EditorInputClassName } from "~/editor-control/constant/EditorInputClassName";
import type { EditorValueControlProps } from "~/editor-control/type/EditorValueControlProps";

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
} & EditorValueControlProps.Named) => (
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
			className={EditorInputClassName}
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
