import type { ReactNode } from "react";

import { StudioSectionNavigationSeparator } from "~studio/authoring-shell/ui/StudioSectionNavigationSeparator";

/** Keeps Studio identity, routed tabs, and the primary action in one compact row. */
export const StudioSectionNavigation = ({
	action,
	leading,
	tabs,
	title,
}: {
	readonly action?: ReactNode;
	readonly leading?: ReactNode;
	readonly tabs?: ReactNode;
	readonly title?: ReactNode;
}) => (
	<header
		className="flex min-w-0 flex-wrap items-center gap-3"
		data-ui="StudioSectionNavigation"
	>
		{leading}
		{tabs === undefined ? null : (
			<div
				className="min-w-0 max-w-full"
				data-ui="StudioSectionNavigationTabs"
			>
				{tabs}
			</div>
		)}
		{tabs === undefined || title === undefined ? null : <StudioSectionNavigationSeparator />}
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
