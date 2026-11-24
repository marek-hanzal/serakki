import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import type { StudioValueControlProps } from "~studio/studio-control/type/StudioValueControlProps";

export const StudioTextControl = ({
	autoComplete,
	clearLabel,
	description,
	error,
	field,
	label,
	name,
	onChangeFn,
	placeholder,
	readOnly,
	required = true,
	value,
}: {
	readonly autoComplete?: string;
	readonly clearLabel?: string;
	readonly onChangeFn: (value: string) => void;
	readonly placeholder?: string;
	readonly readOnly?: boolean;
	readonly value: string;
} & StudioValueControlProps.Named) => (
	<StudioValueField
		description={description}
		error={error}
		field={field}
		label={label}
		required={required}
	>
		<div className="flex min-w-0 items-center gap-2">
			<input
				type="text"
				name={name}
				value={value}
				autoComplete={autoComplete}
				className={`${StudioInputClassName} min-w-0 flex-1`}
				placeholder={placeholder}
				readOnly={readOnly}
				onChange={(event) => onChangeFn(event.currentTarget.value)}
				{...readDataUiFn({
					dataUi: "StudioTextControlInput",
					state: {
						invalid: error !== undefined,
					},
				})}
			/>
			{clearLabel === undefined ? null : (
				<StudioClearButton
					data-action={`clear ${label.toLowerCase()}`}
					title={clearLabel}
					disabled={readOnly || value === ""}
					onClick={() => onChangeFn("")}
				/>
			)}
		</div>
	</StudioValueField>
);
