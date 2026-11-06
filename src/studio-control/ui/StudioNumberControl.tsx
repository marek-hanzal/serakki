import type { ReactNode } from "react";

import type { StudioValueControlProps } from "~/studio-control/type/StudioValueControlProps";
import { StudioNumericControl } from "~/studio-control/ui/StudioNumericControl";

export const StudioNumberControl = ({
	step = 1,
	...props
}: {
	readonly clearLabel?: string;
	readonly disabled?: boolean;
	readonly trailing?: ReactNode;
	readonly labelVisible?: boolean;
	readonly max?: number;
	readonly min?: number;
	readonly onClearFn?: () => void;
	readonly onChangeFn: (value: number) => void;
	readonly step?: number;
	readonly value: number;
} & StudioValueControlProps.Named) => (
	<StudioNumericControl
		{...props}
		step={step}
	/>
);
