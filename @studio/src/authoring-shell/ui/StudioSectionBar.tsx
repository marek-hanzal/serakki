import { Scrollable } from "~/primitive/ui/Scrollable";
import type { PropsWithChildren, ReactNode } from "react";

/** Keeps section links separate from primary actions, with optional help always last. */
export const StudioSectionBar = ({
	children,
	actions,
	help,
}: PropsWithChildren<{
	readonly actions?: ReactNode;
	readonly help?: ReactNode;
}>) => (
	<div
		className="flex min-w-0 items-center gap-3 border-t border-line px-3 text-sm"
		data-ui="StudioSectionBar"
	>
		<Scrollable
			axis="horizontal"
			as="nav"
			className="min-w-0"
		>
			<div className="flex min-w-max items-center gap-1">{children}</div>
		</Scrollable>
		<div className="ml-auto flex shrink-0 items-center gap-3 [&_[data-ui=StudioPageHelpOpen]]:w-5">
			{actions}
			{help}
		</div>
	</div>
);
