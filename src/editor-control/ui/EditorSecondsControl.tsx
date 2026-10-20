import { EditorDurationHint } from "~/editor-control/ui/EditorDurationHint";

import type { EditorValueControlProps } from "~/editor-control/type/EditorValueControlProps";
import { EditorNumericControl } from "~/editor-control/ui/EditorNumericControl";

export const EditorSecondsControl = ({
	step = 0.001,
	...props
}: {
	readonly clearLabel?: string;
	readonly disabled?: boolean;
	readonly max?: number;
	readonly min?: number;
	readonly step?: number;
	readonly onChangeFn: (value: number) => void;
	readonly value: number;
} & EditorValueControlProps.Named) => (
	<EditorNumericControl
		{...props}
		step={step}
	>
		<EditorDurationHint seconds={Number.isNaN(props.value) ? undefined : props.value} />
	</EditorNumericControl>
);
