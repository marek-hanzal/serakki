import { Markdown } from "~/ui/ui/Markdown";
import { ArrowUpRight, Factory } from "lucide-react";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";
import { OutcomeDetail } from "~/item-authoring/ui/OutcomeDetail";

import { ProductionBadges } from "~/production-authoring/ui/ProductionBadges";
import { LineEditLink } from "~/production-authoring/ui/LineEditLink";

/** Keeps the item overview to two authored lines, with full outcome semantics. */
export const ProductionSummaryDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const productions = item.production?.lines ?? [];
	return (
		<div className="grid">
			{item.production === undefined ? (
				<StudioRootCard dataUi="StudioItemProductionDisabledCard">
					<DisabledCapabilityDetail
						capability="production"
						itemUid={item.uid}
						title="Let this item produce other items."
						actionLabel="Enable"
						icon={Factory}
					/>
				</StudioRootCard>
			) : (
				<div
					className="grid content-start gap-3"
					data-ui="StudioItemProductionSummaryContent"
				>
					{productions.slice(0, 2).map((production) => {
						const line = item.lines.find(({ uid }) => uid === production.lineUid);
						if (line === undefined) return null;
						return (
							<StudioRootCard
								key={production.uid}
								dataUi="StudioItemProductionOutputCard"
							>
								<OutcomeDetail
									item={item}
									outcome={line.outcome}
									title={
										<span className="inline-flex flex-wrap items-center gap-2">
											<LineEditLink
												itemUid={item.uid}
												lineUid={line.uid}
												productionUid={production.uid}
												sectionId="production"
											>
												{line.title}
												<ArrowUpRight className="size-4 shrink-0 text-muted transition-colors group-hover:text-accent" />
											</LineEditLink>
											<ProductionBadges production={production} />
										</span>
									}
									emptyLabel="No outcome"
									description={
										<Markdown>
											What this action can create or change. Amounts, chances
											and conditions determine the final result.
										</Markdown>
									}
								/>
							</StudioRootCard>
						);
					})}
				</div>
			)}
		</div>
	);
};
