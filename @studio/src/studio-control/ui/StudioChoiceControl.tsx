import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { Select } from "~/primitive/ui/Select";
import type { useSelectController } from "~/primitive/ui/useSelectController";

import type { StudioValueControlProps } from "~studio/studio-control/type/StudioValueControlProps";

export const StudioChoiceControl = <Value extends string | number>({
	description,
	disabled = false,
	error,
	field,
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
	readonly options: ReadonlyArray<useSelectController.Option<Value>>;
	readonly value: Value | undefined;
} & StudioValueControlProps) => (
	<StudioValueField
		as="div"
		dataUi="StudioChoiceControl"
		description={description}
		error={error}
		field={field}
		label={label}
		labelVisible={labelVisible}
		required={required}
	>
		<Select
			fill
			label={label}
			size="control"
			disabled={disabled}
			invalid={error !== undefined}
			onChangeFn={onChangeFn}
			options={options}
			value={value}
		/>
	</StudioValueField>
);
