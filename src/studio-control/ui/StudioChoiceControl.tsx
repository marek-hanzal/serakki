import type { ReactNode } from "react";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { SegmentedControl } from "~/ui/ui/SegmentedControl";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

import type { StudioValueControlProps } from "~/studio-control/type/StudioValueControlProps";

export const StudioChoiceControl = <Value extends string>({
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
	readonly options: ReadonlyArray<{
		readonly icon?: ReactNode;
		readonly description?: ReactNode;
		readonly disabled?: boolean;
		readonly label: string;
		readonly menuOptions?: readonly ActionMenuOption[];
		readonly value: Value;
	}>;
	readonly value: Value | undefined;
} & StudioValueControlProps) => (
	<StudioValueField
		as="fieldset"
		dataUi="StudioChoiceControl"
		description={description}
		error={error}
		label={label}
		labelVisible={labelVisible}
		required={required}
	>
		<SegmentedControl
			dataUi="StudioChoiceControlOptions"
			disabled={disabled}
			invalid={error !== undefined}
			onChangeFn={onChangeFn}
			optionDataUi="StudioChoiceControlOption"
			options={options}
			value={value}
		/>
	</StudioValueField>
);
