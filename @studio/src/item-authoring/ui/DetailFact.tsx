import type { ReactNode } from "react";
import { StudioInfoTooltip } from "~studio/studio-control/ui/StudioInfoTooltip";
import { Fact } from "~studio/ui/ui/Fact";

export const DetailFact = ({
	description,
	label,
	mono = false,
	value,
}: {
	readonly description?: ReactNode;
	readonly label: string;
	readonly mono?: boolean;
	readonly value: ReactNode;
}) => (
	<Fact
		label={label}
		labelSuffix={
			description === undefined ? undefined : <StudioInfoTooltip content={description} />
		}
		mono={mono}
		value={value}
	/>
);
