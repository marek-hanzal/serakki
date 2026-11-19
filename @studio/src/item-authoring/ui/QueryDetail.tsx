import type { z } from "zod";
import { Markdown } from "~studio/ui/ui/Markdown";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";

import { StudioInfoTooltip } from "~studio/studio-control/ui/StudioInfoTooltip";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import { ConditionDistancePresentation } from "~studio/item-query/ui/ConditionDistancePresentation";
import { SelectorDetail } from "~studio/item-authoring/ui/SelectorDetail";

/** Presents one authored item query with its linked item and reach. */
export const QueryDetail = ({
	query,
	heading,
	description,
	eyebrow,
}: {
	readonly query: z.infer<typeof ConditionQuerySchema>;
	readonly heading?: ReactNode;
	readonly description?: ReactNode;
	readonly eyebrow?: ReactNode;
}) => (
	<SelectorDetail
		selector={query.selector}
		eyebrow={eyebrow}
		description={
			<>
				{description}
				<span className="flex flex-wrap items-center gap-1 text-xs text-muted">
					{heading === undefined ? null : (
						<>
							<span className="font-medium">{heading}</span>
							<ArrowRight className="mx-1 size-4 shrink-0" />
						</>
					)}
					{ConditionDistancePresentation[query.distance].label}
					<StudioInfoTooltip
						content={
							<Markdown>
								{ConditionDistancePresentation[query.distance].description}
							</Markdown>
						}
					/>
				</span>
			</>
		}
	/>
);
