import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioSelect } from "~studio/studio-control/ui/StudioSelect";
import type { useStudioSelectController } from "~studio/studio-control/ui/useStudioSelectController";

import type { StudioValueControlProps } from "~studio/studio-control/type/StudioValueControlProps";

export const StudioChoiceControl = <Value extends string | number>({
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
	readonly options: ReadonlyArray<useStudioSelectController.Option<Value>>;
	readonly value: Value | undefined;
} & StudioValueControlProps) => (
	<StudioValueField
		as="div"
		dataUi="StudioChoiceControl"
		description={description}
		error={error}
		label={label}
		labelVisible={labelVisible}
		required={required}
	>
		<StudioSelect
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
