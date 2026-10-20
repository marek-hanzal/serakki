import type { ReactNode } from "react";
import { EditorInfoTooltip } from "~/editor-control/ui/EditorInfoTooltip";
import { Fact } from "~/ui/ui/Fact";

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
			description === undefined ? undefined : <EditorInfoTooltip content={description} />
		}
		mono={mono}
		value={value}
	/>
);
