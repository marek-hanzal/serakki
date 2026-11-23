import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";

/** Optional authored prose with a fixed row count. */
export const StudioTextAreaControl = ({
	error,
	label,
	name,
	onChangeFn,
	rows = 4,
	value,
}: {
	readonly error?: string;
	readonly label: string;
	readonly name?: string;
	readonly onChangeFn: (value: string) => void;
	readonly rows?: number;
	readonly value: string;
}) => (
	<StudioValueField
		error={error}
		label={label}
	>
		<textarea
			name={name}
			value={value}
			className={`${StudioInputClassName} resize-none leading-6`}
			rows={rows}
			onChange={(event) => onChangeFn(event.currentTarget.value)}
			{...readDataUiFn({
				dataUi: "StudioTextAreaControlInput",
				state: {
					invalid: error !== undefined,
				},
			})}
		/>
	</StudioValueField>
);
