import { Markdown } from "~/ui/ui/Markdown";
import { Clock, Hourglass } from "lucide-react";
import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { WeightedLinesDetail } from "~/item-authoring/ui/WeightedLinesDetail";
import { OutcomeDetail } from "~/item-authoring/ui/OutcomeDetail";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";

/** Presents either timer and its authored action. */
export const TimerDetail = ({
	item,
	kind,
}: {
	readonly item: ItemSchema.Type;
	readonly kind: "interval" | "lifetime";
}) => {
	const timer = item[kind];
	const lifetime = kind === "lifetime";
	const title = lifetime ? "Lifetime" : "Interval";
	const duration = lifetime ? item.lifetime?.durationMs : item.interval?.intervalMs;
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui={`Studio${title}Detail`}
		>
			{duration === undefined ? (
				<StudioRootCard dataUi={`Studio${title}DisabledCard`}>
					<DisabledCapabilityDetail
						capability={kind}
						itemUid={item.uid}
						actionLabel="Enable"
						icon={lifetime ? Hourglass : Clock}
						title={`No ${title} configured`}
						summary={
							lifetime
								? "Give this item a finite Lifetime."
								: "Add a recurring Interval to this item."
						}
						size="large"
					/>
				</StudioRootCard>
			) : (
				<StudioRootCard dataUi={`Studio${title}ScheduleCard`}>
					<DetailFacts>
						<DetailFact
							label={title}
							description={
								<Markdown>
									{lifetime
										? "Time until the configured action is attempted once. The countdown continues in storage. Add a Remove Outcome if the Item should disappear at expiry."
										: "Time between automatic attempts on the Board. Each pulse runs the configured Outputs or tries one ready Line."}
								</Markdown>
							}
							value={formatDurationFn(duration)}
						/>
					</DetailFacts>
				</StudioRootCard>
			)}
			{match(timer)
				.with(undefined, () => null)
				.with(
					{
						type: P.union("sequence", "roll", "roll-set"),
					},
					(outcome) => (
						<StudioRootCard dataUi={`Studio${title}OutcomesCard`}>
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
							sectionId: kind,
						}}
						value={lines}
					/>
				))}
		</div>
	);
};
