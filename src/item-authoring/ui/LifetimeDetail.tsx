import { Markdown } from "~/ui/ui/Markdown";
import { Hourglass } from "lucide-react";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { WeightedLinesDetail } from "~/item-authoring/ui/WeightedLinesDetail";
import { OutcomeDetail } from "~/item-authoring/ui/OutcomeDetail";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";

/** Presents the finite timer and its configured action. */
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
									Time until the configured action is attempted once. The
									countdown continues in storage. Add a Remove Outcome if the Item
									should disappear at expiry.
								</Markdown>
							}
							value={formatDurationFn(timer.durationMs)}
						/>
					</DetailFacts>
				</StudioRootCard>
			)}
			{match(timer)
				.with(undefined, () => null)
				.with(
					{
						type: "sequence",
					},
					(outcome) => (
						<StudioRootCard dataUi="StudioLifetimeOutcomesCard">
							<OutcomeDetail
								item={item}
								outcome={outcome}
							/>
						</StudioRootCard>
					),
				)
				.otherwise(({ lines }) => (
					<WeightedLinesDetail
						item={item}
						target={{
							sectionId: "lifetime",
						}}
						value={lines}
					/>
				))}
		</div>
	);
};
