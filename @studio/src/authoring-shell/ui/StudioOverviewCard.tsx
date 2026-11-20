import type { ReactNode } from "react";

import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";

/** Uses the same section header and content surface as authored item details. */
export const StudioOverviewCard = ({
	action,
	body,
	dataUi = "StudioOverviewCard",
	title,
}: {
	readonly action: ReactNode;
	readonly body: ReactNode;
	readonly dataUi?: string;
	readonly title: string;
}) => (
	<section
		className="grid min-w-0 grid-rows-[auto_1fr] gap-3"
		data-ui={dataUi}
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
