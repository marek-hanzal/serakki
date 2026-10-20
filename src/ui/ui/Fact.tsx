import type { ReactNode } from "react";

export const Fact = ({
	dataUi,
	label,
	labelSuffix,
	mono = false,
	value,
}: {
	readonly dataUi?: string;
	readonly label: string;
	readonly labelSuffix?: ReactNode;
	readonly mono?: boolean;
	readonly value: ReactNode;
}) => (
	<div
		className="grid min-w-0 self-start gap-1"
		data-ui={dataUi}
		data-label={label}
	>
		<dt className="flex items-center gap-1 text-xs font-medium uppercase tracking-[0.08em] text-muted">
			{label}
			{labelSuffix}
		</dt>
		<dd
			className={`min-w-0 text-pretty text-sm font-medium leading-snug text-foreground ${
				mono ? "break-all font-mono" : ""
			}`}
		>
			{value}
		</dd>
	</div>
);
