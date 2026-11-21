// long-file: 383 lines; one Atmosphere phase timeline editor: the 24h gap, blend-fit and insertion rules serve only its add, move and remove handlers and its phase collection.
import { GameClock } from "~/game-time/constant/GameClock";
import type { z } from "zod";
import { useStudioUidCreation } from "~studio/authoring-session/ui/useStudioUidCreation";
import { Clock } from "lucide-react";
import { useRef, useState } from "react";
import { match } from "ts-pattern";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";
import { AtmosphereLightingFields } from "~studio/atmosphere-authoring/ui/AtmosphereLightingFields";
import { AtmospherePreview } from "~studio/atmosphere-authoring/ui/AtmospherePreview";
import { AtmospherePhaseDetail } from "~studio/atmosphere-authoring/ui/AtmospherePhaseDetail";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmospherePhaseSchema } from "~/atmosphere/schema/AtmospherePhaseSchema";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { StudioCollectionOption } from "~studio/studio-control/ui/StudioCollectionOption";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { StudioTimeInput } from "~studio/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";

const readIncomingGapFn = (time: number, previousTime: number) =>
	(time - previousTime + GameClock.DayMs) % GameClock.DayMs;

const readBlendErrorFn = (
	phases: readonly z.infer<typeof AtmospherePhaseSchema>[],
	index: number,
) => {
	const phase = phases[index];
	const previous = phases.at(index - 1);
	if (phases.length < 2 || phase === undefined || previous === undefined) return undefined;
	const duration = phase.blend.duration;
	if (!Number.isFinite(duration)) return "Enter a transition duration in HH:mm.";
	const gap = readIncomingGapFn(phase.timeOfDayMs, previous.timeOfDayMs);
	return Math.round(duration * GameClock.MinuteMs) > gap
		? `The transition must fit between ${formatGameTimeFn(previous.timeOfDayMs)} and ${formatGameTimeFn(phase.timeOfDayMs)}.`
		: undefined;
};

const canInsertPhaseFn = (
	phases: readonly z.infer<typeof AtmospherePhaseSchema>[],
	time: number,
) => {
	if (phases.some((phase) => phase.timeOfDayMs === time)) return false;
	if (phases.length < 2) return true;
	const next = phases.find((phase) => phase.timeOfDayMs > time) ?? phases[0];
	return (
		Math.round(next.blend.duration * GameClock.MinuteMs) <=
		readIncomingGapFn(next.timeOfDayMs, time)
	);
};

const clearIncomingBlendFn = (phase: z.infer<typeof AtmospherePhaseSchema>) => ({
	...phase,
	blend: {
		...phase.blend,
		duration: 0,
	},
});

const readAddTimeFn = (phases: readonly z.infer<typeof AtmospherePhaseSchema>[], start: number) => {
	const firstMinute = Math.ceil(start / GameClock.MinuteMs) * GameClock.MinuteMs;
	for (let offset = 0; offset < GameClock.DayMs; offset += GameClock.MinuteMs) {
		const time = (firstMinute + offset) % GameClock.DayMs;
		if (canInsertPhaseFn(phases, time)) return time;
	}
	return undefined;
};

/** The shared Studio collection owns list and detail navigation. */
export const AtmosphereTimelineFields = ({
	value,
	initialPhaseUid,
	onChangeFn,
	onPhaseSelectFn,
	referencedPhaseUids,
	validationIssues = [],
}: {
	readonly value: AtmosphereLightingSchema.Type;
	readonly initialPhaseUid?: number;
	readonly onChangeFn?: (value: AtmosphereLightingSchema.Type) => void;
	readonly onPhaseSelectFn?: (uid: number | undefined) => void;
	readonly referencedPhaseUids?: ReadonlySet<number>;
	readonly validationIssues?: readonly StudioFormValidationIssue[];
}) => {
	const creation = useStudioUidCreation();
	const currentValue = useRef(value);
	currentValue.current = value;
	const { phases } = value;
	const initialIndex = phases.findIndex(({ uid }) => uid === initialPhaseUid);
	const [selectedIndex, setSelectedIndexFn] = useState(Math.max(0, initialIndex));
	const [timeError, setTimeErrorFn] = useState<string>();
	const [durationError, setDurationErrorFn] = useState<string>();
	const index = Math.max(0, Math.min(selectedIndex, phases.length - 1));
	const addTime =
		onChangeFn === undefined
			? undefined
			: readAddTimeFn(phases, phases[index]?.timeOfDayMs ?? 12 * GameClock.HourMs);
	const changePhasesFn = (next: z.infer<typeof AtmospherePhaseSchema>[]) =>
		onChangeFn?.({
			...value,
			phases: next,
		});
	const selectPhaseFn = (nextIndex: number) => {
		setTimeErrorFn(undefined);
		setDurationErrorFn(undefined);
		setSelectedIndexFn(nextIndex);
	};
	const placePhaseFn = (
		replacement: z.infer<typeof AtmospherePhaseSchema>,
		replacedIndex: number,
	) => {
		const remaining = phases.filter((_, phaseIndex) => phaseIndex !== replacedIndex);
		const [only] = remaining;
		// An all-day appearance had no incoming blend to carry into a new cycle.
		if (remaining.length === 1 && phases.length === 1 && only !== undefined)
			remaining[0] = clearIncomingBlendFn(only);
		const next = [
			...remaining,
			replacement,
		].sort((a, b) => a.timeOfDayMs - b.timeOfDayMs);
		const invalid = next.find(
			(_, phaseIndex) => readBlendErrorFn(next, phaseIndex) !== undefined,
		);
		if (invalid !== undefined) {
			setTimeErrorFn(
				`Shorten the transition into ${formatGameTimeFn(invalid.timeOfDayMs)} before moving this phase.`,
			);
			return;
		}
		selectPhaseFn(next.indexOf(replacement));
		onPhaseSelectFn?.(replacement.uid);
		changePhasesFn(next);
	};
	const addPhaseFn = () => {
		const preset = DefaultAtmosphereLighting.phases.find(
			({ timeOfDayMs }) => timeOfDayMs === 12 * GameClock.HourMs,
		);
		const frame = phases[index]?.frame ?? preset?.frame;
		if (addTime === undefined || frame === undefined) return false;
		return creation.createFn((uid) => {
			if (currentValue.current !== value) return false;
			placePhaseFn(
				{
					uid,
					title: "",
					timeOfDayMs: addTime,
					frame: structuredClone(frame),
					blend: {
						duration: 0,
					},
				},
				-1,
			);
		});
	};
	const removePhaseFn = (removedIndex: number) => {
		const next = phases.filter((_, phaseIndex) => phaseIndex !== removedIndex);
		// The remaining appearance is constant. Its old incoming blend has lost its source.
		const [only] = next;
		if (next.length === 1 && only !== undefined) next[0] = clearIncomingBlendFn(only);
		if (removedIndex === index) onPhaseSelectFn?.(undefined);
		changePhasesFn(next);
	};
	const changePhaseFn = (replacement: z.infer<typeof AtmospherePhaseSchema>) =>
		changePhasesFn(
			phases.map((phase) => (phase.uid === replacement.uid ? replacement : phase)),
		);
	const phaseLabelFn = (entry: number) => {
		const phase = phases[entry];
		const schedule = phases.length === 1 ? "All day" : formatGameTimeFn(phase.timeOfDayMs);
		return `${phase.title.trim() || "Untitled phase"} · ${schedule}`;
	};

	return (
		<StudioCollectionSelector
			dataUi="AtmospherePhases"
			label="Phases"
			count={phases.length}
			panel={{
				root: true,
				title: "Phases",
				entryTitle: "Phase",
				entryTitleFn: phaseLabelFn,
				createLabel: onChangeFn === undefined ? undefined : "Create phase",
				icon: Clock,
				initialOpen: initialIndex >= 0,
			}}
			addChoiceTitle={
				addTime === undefined
					? "Shorten a transition to make room for a phase"
					: `Create phase at ${formatGameTimeFn(addTime)}`
			}
			selectedIndex={index}
			itemKeyFn={(entry) => phases[entry].uid}
			itemLabelFn={phaseLabelFn}
			renderItemContentFn={(entry, label) => {
				const { timeOfDayMs, blend } = phases[entry];
				const start =
					(timeOfDayMs -
						Math.round(blend.duration * GameClock.MinuteMs) +
						GameClock.DayMs) %
					GameClock.DayMs;
				return (
					<StudioCollectionOption label={label}>
						{phases.length > 1 && blend.duration > 0 ? (
							<span className="text-xs text-subtle tabular-nums">
								Transition {formatGameTimeFn(start)}–{formatGameTimeFn(timeOfDayMs)}
							</span>
						) : null}
					</StudioCollectionOption>
				);
			}}
			onSelectedIndexChangeFn={(entry) => {
				// Create sorts the new phase and selects it before the shared append notification.
				if (entry < phases.length) selectPhaseFn(entry);
			}}
			onEntrySelectFn={(entry) => onPhaseSelectFn?.(phases[entry].uid)}
			onAddFn={addTime === undefined ? undefined : addPhaseFn}
			onRemoveFn={onChangeFn === undefined ? undefined : removePhaseFn}
			removeDisabledFn={(entry) => referencedPhaseUids?.has(phases[entry].uid) === true}
		>
			{(entry) => {
				const phase = phases[entry];
				if (onChangeFn === undefined)
					return (
						<AtmospherePhaseDetail
							phase={phase}
							lighting={value}
						/>
					);
				const blendError = durationError ?? readBlendErrorFn(phases, entry);
				return (
					<div className="grid gap-6">
						<div className={phases.length > 1 ? "grid grid-cols-2 gap-4" : undefined}>
							<StudioTextControl
								label="Name"
								value={phase.title}
								description={
									referencedPhaseUids?.has(phase.uid)
										? "Remove the Rules that reference this phase before deleting it."
										: undefined
								}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"lighting",
									"phases",
									entry,
									"title",
								)}
								onChangeFn={(title) =>
									changePhaseFn({
										...phase,
										title,
									})
								}
							/>
							{phases.length > 1 ? (
								<StudioValueField
									label="Phase start"
									error={creation.error ?? timeError}
								>
									<StudioTimeInput
										dataUi="AtmospherePhaseTime"
										title="Phase start"
										time={phase.timeOfDayMs}
										invalid={timeError !== undefined}
										onCommitFn={(time) => {
											if (time === phase.timeOfDayMs) {
												setTimeErrorFn(undefined);
												return;
											}
											if (
												phases.some((other) => other.timeOfDayMs === time)
											) {
												setTimeErrorFn(
													"Another phase already uses this time.",
												);
												return;
											}
											placePhaseFn(
												{
													...phase,
													timeOfDayMs: time,
												},
												entry,
											);
										}}
									/>
								</StudioValueField>
							) : null}
						</div>
						{phases.length > 1 ? (
							<StudioFormDetailPanel
								title="Transition"
								icon={Clock}
								selectionKey={phase.uid}
								triggerFn={(openFn) => (
									<StudioPanelOpenButton
										data-action="open atmosphere transition"
										label="Transition"
										summary={match(phase.blend)
											.with(
												{
													duration: 0,
												},
												() => "Instant change",
											)
											.otherwise(
												({ duration }) =>
													`${formatGameTimeFn(duration * GameClock.MinuteMs)} · Whole scene blend`,
											)}
										icon={Clock}
										onOpenFn={openFn}
									/>
								)}
							>
								{() => (
									<StudioValueField
										label="Transition duration"
										description="The previous and new appearances blend across the whole scene at once. The blend finishes at Phase start. Use 00:00 for an instant change."
										error={blendError}
									>
										<StudioTimeInput
											dataUi="AtmosphereBlendDuration"
											kind="duration"
											title="Transition duration"
											time={phase.blend.duration}
											invalid={blendError !== undefined}
											onCommitFn={(duration) => {
												const replacement = {
													...phase,
													blend: {
														...phase.blend,
														duration,
													},
												};
												const error = readBlendErrorFn(
													phases.map((phase, phaseIndex) =>
														phaseIndex === entry ? replacement : phase,
													),
													entry,
												);
												setDurationErrorFn(error);
												if (error === undefined) changePhaseFn(replacement);
											}}
										/>
									</StudioValueField>
								)}
							</StudioFormDetailPanel>
						) : null}
						<AtmosphereLightingFields
							value={phase.frame}
							phasePreview={
								<AtmospherePreview
									time={phase.timeOfDayMs}
									lighting={{
										...value,
										phases: [
											{
												...phase,
												title: "Preview",
											},
										],
									}}
								/>
							}
							onChangeFn={(frame) =>
								changePhaseFn({
									...phase,
									frame,
								})
							}
						/>
					</div>
				);
			}}
		</StudioCollectionSelector>
	);
};
