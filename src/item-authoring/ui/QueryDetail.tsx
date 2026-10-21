import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Tx } from "~/translation/ui/Tx";
import { Mx } from "~/translation/ui/Mx";
import { StudioInfoTooltip } from "~/studio-control/ui/StudioInfoTooltip";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import { ConditionDistancePresentation } from "~/item-query/ui/ConditionDistancePresentation";
import { SelectorDetail } from "~/item-authoring/ui/SelectorDetail";

/** Presents one authored item query with its linked item and reach. */
export const QueryDetail = ({
	query,
	heading,
	description,
	eyebrow,
}: {
	readonly query: ConditionQuerySchema.Type;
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
					<Tx label={ConditionDistancePresentation[query.distance].label} />
					<StudioInfoTooltip
						content={
							<Mx label={ConditionDistancePresentation[query.distance].description} />
						}
					/>
				</span>
			</>
		}
	/>
);
