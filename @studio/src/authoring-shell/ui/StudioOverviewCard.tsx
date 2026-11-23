import type { ReactNode } from "react";

import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";

/** Uses the same section header and content surface as authored item details. */
export const StudioOverviewCard = ({
	action,
	body,
	title,
}: {
	readonly action: ReactNode;
	readonly body: ReactNode;
	readonly title: string;
}) => (
	<section
		className="grid min-w-0 grid-rows-[auto_1fr] gap-3"
		data-ui="StudioOverviewCard"
	>
		<FormSectionDivider
			title={title}
			action={action}
		/>
		<StudioRootCard className="content-start">
			<div className="text-sm font-medium leading-snug text-foreground">{body}</div>
		</StudioRootCard>
	</section>
);
