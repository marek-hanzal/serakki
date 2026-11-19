import {
	StudioNumericControl,
	type StudioNumericControlProps,
} from "~studio/studio-control/ui/StudioNumericControl";

export const StudioNumberControl = ({
	step = 1,
	...props
}: Omit<StudioNumericControlProps, "step"> & {
	readonly step?: number;
}) => (
	<StudioNumericControl
		{...props}
		step={step}
	/>
);
