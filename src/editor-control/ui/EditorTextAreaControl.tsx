import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { EditorValueField } from "~/editor-control/ui/EditorValueField";
import { EditorInputClassName } from "~/editor-control/constant/EditorInputClassName";
import type { EditorValueControlProps } from "~/editor-control/type/EditorValueControlProps";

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
} & EditorValueControlProps.Named) => (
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
			className={`${EditorInputClassName} ${fill ? "h-full" : ""} resize-none data-[ui-resizable=true]:resize-y leading-6`}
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
