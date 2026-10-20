import type { ReactNode } from "react";

import type { EditorValueControlProps } from "~/editor-control/type/EditorValueControlProps";
import { EditorNumericControl } from "~/editor-control/ui/EditorNumericControl";

export const EditorNumberControl = ({
	step = 1,
	...props
}: {
	readonly clearLabel?: string;
	readonly disabled?: boolean;
	readonly trailing?: ReactNode;
	readonly labelVisible?: boolean;
	readonly max?: number;
	readonly min?: number;
	readonly onChangeFn: (value: number) => void;
	readonly step?: number;
	readonly value: number;
} & EditorValueControlProps.Named) => (
	<EditorNumericControl
		{...props}
		step={step}
	/>
);
