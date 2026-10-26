import { Markdown } from "~/ui/ui/Markdown";
import { RulesDetail } from "~/item-authoring/ui/RulesDetail";
import { Hourglass } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { ProductionDetail } from "~/item-authoring/ui/ProductionDetail";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";

/** Presents authored lifetime timing, rules and owned lines. */
export const LifetimeDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const timer = item.lifetime;
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioLifetimeDetail"
		>
			{timer === undefined ? (
				<StudioRootCard dataUi="StudioLifetimeDisabledCard">
					<DisabledCapabilityDetail
						capability="lifetime"
						itemUid={item.uid}
						actionLabel="Enable"
						icon={Hourglass}
						title="No Lifetime configured"
						summary="Give this item a finite Lifetime."
						size="large"
					/>
				</StudioRootCard>
			) : (
				<StudioRootCard dataUi="StudioLifetimeScheduleCard">
					<DetailFacts>
						<DetailFact
							label="Lifetime"
							description={
								<Markdown>
									Time before this item ends. Its rules can pause the countdown
									independently of Interval.
								</Markdown>
							}
							value={formatDurationFn(timer.durationMs)}
						/>
						<DetailFact
							label="Timer"
							description={
								<Markdown>
									Initial Lifetime status. Its own rules can enable or disable it
									during play.
								</Markdown>
							}
							value={timer.enable ? "Enabled" : "Disabled"}
						/>
					</DetailFacts>
					<RulesDetail rules={timer.rules} />
				</StudioRootCard>
			)}
			{timer === undefined ? null : (
				<ProductionDetail
					item={item}
					kind="lifetime"
				/>
			)}
		</div>
	);
};
