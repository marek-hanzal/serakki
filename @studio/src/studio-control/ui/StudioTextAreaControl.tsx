import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import type { StudioValueControlProps } from "~studio/studio-control/type/StudioValueControlProps";

export const StudioTextAreaControl = ({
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
} & StudioValueControlProps.Named) => (
	<StudioValueField
		description={description}
		error={error}
		fill={fill}
		label={label}
		required={required}
	>
		<textarea
			name={name}
			value={value}
			className={`${StudioInputClassName} ${fill ? "h-full" : ""} resize-none data-[ui-resizable=true]:resize-y leading-6`}
			placeholder={placeholder}
			rows={rows}
			onBlur={onBlurFn}
			onChange={(event) => onChangeFn(event.currentTarget.value)}
			{...readDataUiFn({
				dataUi: "StudioTextAreaControlInput",
				state: {
					invalid: error !== undefined,
					resizable: resizable && !fill,
				},
			})}
		/>
	</StudioValueField>
);
