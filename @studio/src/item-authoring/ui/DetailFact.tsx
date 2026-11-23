import type { ReactNode } from "react";
import { InfoTooltip } from "~studio/studio-control/ui/InfoTooltip";
import { Fact } from "~studio/studio-control/ui/Fact";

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
		labelSuffix={description === undefined ? undefined : <InfoTooltip content={description} />}
		mono={mono}
		value={value}
	/>
);
