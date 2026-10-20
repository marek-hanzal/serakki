import type { ReactNode } from "react";
import { EditorValueField } from "~/editor-control/ui/EditorValueField";
import { SegmentedControl } from "~/ui/ui/SegmentedControl";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

import type { EditorValueControlProps } from "~/editor-control/type/EditorValueControlProps";

export const EditorChoiceControl = <Value extends string>({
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
} & EditorValueControlProps) => (
	<EditorValueField
		as="fieldset"
		dataUi="EditorChoiceControl"
		description={description}
		error={error}
		label={label}
		labelVisible={labelVisible}
		required={required}
	>
		<SegmentedControl
			dataUi="EditorChoiceControlOptions"
			disabled={disabled}
			invalid={error !== undefined}
			onChangeFn={onChangeFn}
			optionDataUi="EditorChoiceControlOption"
			options={options}
			value={value}
		/>
	</EditorValueField>
);
