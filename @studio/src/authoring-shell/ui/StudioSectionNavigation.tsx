import type { ReactNode } from "react";

/** Keeps Studio identity, the title and the primary action in one compact row. */
export const StudioSectionNavigation = ({
	action,
	leading,
	title,
}: {
	readonly action?: ReactNode;
	readonly leading?: ReactNode;
	readonly title?: ReactNode;
}) => (
	<header
		className="flex min-w-0 flex-wrap items-center gap-3"
		data-ui="StudioSectionNavigation"
	>
		{leading}
		{title === undefined ? null : (
			<div
				className="min-w-0 flex-1"
				data-ui="StudioSectionNavigationTitle"
			>
				{title}
			</div>
		)}
		{action === undefined ? null : (
			<div
				className="ml-auto shrink-0"
				data-ui="StudioSectionNavigationAction"
			>
				{action}
			</div>
		)}
	</header>
);
