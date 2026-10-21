import { StudioDurationHint } from "~/studio-control/ui/StudioDurationHint";

import type { StudioValueControlProps } from "~/studio-control/type/StudioValueControlProps";
import { StudioNumericControl } from "~/studio-control/ui/StudioNumericControl";

export const StudioSecondsControl = ({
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
} & StudioValueControlProps.Named) => (
	<StudioNumericControl
		{...props}
		step={step}
	>
		<StudioDurationHint seconds={Number.isNaN(props.value) ? undefined : props.value} />
	</StudioNumericControl>
);
