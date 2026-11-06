import { useState } from "react";
import { match } from "ts-pattern";
import type { SpaceDraft } from "~/space-authoring/type/SpaceDraft";
import type { SpaceSection } from "~/space-authoring/type/SpaceSection";
import { WeightedLinesControl } from "~/production-authoring/ui/WeightedLinesControl";
import { LifetimeActionControl } from "~/production-authoring/ui/LifetimeActionControl";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { ReactionCollectionControl } from "~/reaction/ui/ReactionCollectionControl";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioDurationControl } from "~/studio-control/ui/StudioDurationControl";
import { StudioCapabilityTransition } from "~/studio-control/ui/StudioCapabilityTransition";
import { StudioCapabilityStatus } from "~/studio-control/ui/StudioCapabilityStatus";
import { Button } from "~/ui/ui/Button";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { Clock, Hourglass } from "lucide-react";

/** Space uses the same controlled definitions, schedules and weighted pools as Item authoring. */
export const SpaceExecutionFields = ({
	value,
	section,
	onChangeFn,
}: {
	readonly value: SpaceDraft;
	readonly section: SpaceSection;
	readonly onChangeFn: (value: SpaceDraft) => void;
}) => {
	const { selection } = useLineAuthoring();
	const [selectedConditionUid, setSelectedConditionUidFn] = useState(
		selection.conditionUid ?? value.conditions[0]?.uid ?? "",
	);
	return match(section)
		.with("conditions", () => (
			<ConditionControl
				label="Condition"
				value={selectedConditionUid}
				initialOpen
				onChangeFn={setSelectedConditionUidFn}
			/>
		))
		.with("reactions", () => (
			<ReactionCollectionControl
				value={value.reactions}
				onChangeFn={(reactions) =>
					onChangeFn({
						...value,
						reactions: reactions.length === 0 ? undefined : reactions,
					})
				}
			/>
		))
		.with("interval", "lifetime", (type) => {
			const isLifetime = type === "lifetime";
			const lifetime = isLifetime ? value.lifetime : undefined;
			const interval = isLifetime ? undefined : value.interval;
			const duration = lifetime?.durationMs ?? interval?.intervalMs;
			return (
				<StudioCapabilityTransition enabled={duration !== undefined}>
					{duration === undefined ? (
						<StudioCapabilityStatus
							icon={isLifetime ? Hourglass : Clock}
							title={`No ${isLifetime ? "Lifetime" : "Interval"} configured`}
							summary={
								isLifetime
									? "One countdown and one attempt; the Space remains active."
									: "Periodic attempts from this exact instance, including offscreen."
							}
							actionLabel="Enable"
							onEnableFn={() =>
								onChangeFn({
									...value,
									[type]: isLifetime
										? {
												type: "sequence",
												durationMs: 1000,
												outcome: [],
											}
										: {
												intervalMs: 1000,
												lines: [],
											},
								})
							}
						/>
					) : (
						<div className="grid gap-4">
							<StudioFormCard>
								<StudioDurationControl
									label="Duration (mm:ss)"
									min={100}
									step={100}
									value={duration}
									description={
										isLifetime
											? "Attempt once at zero. Missing inputs or blocked Outcomes consume the event; reaching zero does not destroy the Space."
											: "Each pulse attempts once. Missing inputs or blocked Outcomes skip the pulse without spending inputs."
									}
									onChangeFn={(milliseconds) =>
										onChangeFn(
											lifetime !== undefined
												? {
														...value,
														lifetime: {
															...lifetime,
															durationMs: milliseconds,
														},
													}
												: {
														...value,
														interval: {
															lines: interval?.lines ?? [],
															intervalMs: milliseconds,
														},
													},
										)
									}
								/>
								<Button
									data-action={`disable space ${type}`}
									onClick={() =>
										onChangeFn({
											...value,
											[type]: undefined,
										})
									}
								>
									Disable {isLifetime ? "Lifetime" : "Interval"}
								</Button>
							</StudioFormCard>
							{lifetime !== undefined ? (
								<LifetimeActionControl
									value={lifetime}
									onChangeFn={(lifetime) =>
										onChangeFn({
											...value,
											lifetime,
										})
									}
								/>
							) : (
								<WeightedLinesControl
									value={interval?.lines}
									onChangeFn={(lines) =>
										onChangeFn({
											...value,
											interval: {
												intervalMs: duration,
												lines,
											},
										})
									}
								/>
							)}
						</div>
					)}
				</StudioCapabilityTransition>
			);
		})
		.otherwise(() => null);
};
