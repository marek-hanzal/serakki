// long-file: 264 lines; one Atmosphere phase timeline: the 24h gap and insertion rules, the failed-Save phase focus and the open-phase report serve only its selection, its add, move and remove handlers and its phase collection; each phase's fields live in AtmospherePhaseFields.
import { GameClock } from "~/game-time/constant/GameClock";
import type { z } from "zod";
import type { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioUidCreation } from "~studio/authoring-session/ui/useStudioUidCreation";
import { Clock } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { match, P } from "ts-pattern";
import { AtmospherePhaseDetail } from "~studio/atmosphere-authoring/ui/AtmospherePhaseDetail";
import { AtmospherePhaseFields } from "~studio/atmosphere-authoring/ui/AtmospherePhaseFields";
import { DefaultAtmosphereLighting } from "~studio/atmosphere-authoring/constant/DefaultAtmosphereLighting";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmospherePhaseSchema } from "~/atmosphere/schema/AtmospherePhaseSchema";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";
import { readStudioFormValidationIssuesFn } from "~studio/studio-control/fn/readStudioFormValidationIssuesFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { StudioCollectionOption } from "~studio/studio-control/ui/StudioCollectionOption";
import { StudioCollectionPanel } from "~studio/studio-control/ui/StudioCollectionPanel";

const readIncomingGapFn = (time: number, previousTime: number) =>
	(time - previousTime + GameClock.DayMs) % GameClock.DayMs;

const canInsertPhaseFn = (
	phases: readonly z.infer<typeof AtmospherePhaseSchema>[],
	time: number,
) => {
	if (phases.some((phase) => phase.timeOfDayMs === time)) return false;
	if (phases.length < 2) return true;
	const next = phases.find((phase) => phase.timeOfDayMs > time) ?? phases[0];
	return next.blend.durationMs <= readIncomingGapFn(next.timeOfDayMs, time);
};

const clearIncomingBlendFn = (phase: z.infer<typeof AtmospherePhaseSchema>) => ({
	...phase,
	blend: {
		...phase.blend,
		durationMs: 0,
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

/**
 * The shared Studio collection owns list and detail navigation. A failed Save opens the phase
 * holding its first issue once, and that phase's Transition pane when the issue lies in its blend.
 */
export const AtmosphereTimelineFields = ({
	value,
	initialPhaseUid,
	onChangeFn,
	onPhaseSelectFn,
	referencedPhaseUids,
	validationIssues = [],
	submission,
}: {
	readonly value: AtmosphereLightingSchema.Type;
	readonly initialPhaseUid?: number;
	readonly onChangeFn?: (value: AtmosphereLightingSchema.Type) => void;
	readonly onPhaseSelectFn?: (uid: number | undefined) => void;
	readonly referencedPhaseUids?: ReadonlySet<number>;
	readonly validationIssues?: readonly StudioFormValidationIssue[];
	readonly submission?: useStudioCatalogEntryDraft.Submission;
}) => {
	const creation = useStudioUidCreation();
	const currentValue = useRef(value);
	currentValue.current = value;
	const { phases } = value;
	const initialIndex = phases.findIndex(({ uid }) => uid === initialPhaseUid);
	const [selectedIndex, setSelectedIndexFn] = useState(Math.max(0, initialIndex));
	// The phase a route opens records itself once, as each later selection does.
	useEffect(() => {
		onPhaseSelectFn?.(initialIndex < 0 ? undefined : initialPhaseUid);
	}, []);
	const focus = match(submission?.issues[0]?.path)
		.with(
			[
				"lighting",
				"phases",
				P.number,
				...P.array(),
			],
			(path) => ({
				index: path[2],
				transition: path[3] === "blend",
			}),
		)
		.otherwise(() => undefined);
	const focusRequest =
		focus === undefined || submission === undefined
			? undefined
			: {
					index: focus.index,
					attempt: submission.attempt,
				};
	// The selection is this owner's, so the focused phase becomes the selected one here.
	const lastFocusAttempt = useRef<number>(undefined);
	useLayoutEffect(() => {
		if (focusRequest === undefined || lastFocusAttempt.current === focusRequest.attempt) return;
		lastFocusAttempt.current = focusRequest.attempt;
		setSelectedIndexFn(focusRequest.index);
		onPhaseSelectFn?.(phases[focusRequest.index]?.uid);
	}, [
		focusRequest?.index,
		focusRequest?.attempt,
	]);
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
		setSelectedIndexFn(next.indexOf(replacement));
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
						durationMs: 0,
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
		<StudioCollectionPanel
			dataUi="AtmospherePhases"
			count={phases.length}
			content={{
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
			focusRequest={focusRequest}
			itemKeyFn={(entry) => phases[entry].uid}
			itemLabelFn={phaseLabelFn}
			renderItemContentFn={(entry, label) => {
				const { timeOfDayMs, blend } = phases[entry];
				const start = (timeOfDayMs - blend.durationMs + GameClock.DayMs) % GameClock.DayMs;
				return (
					<StudioCollectionOption label={label}>
						{phases.length > 1 && blend.durationMs > 0 ? (
							<span className="text-xs text-subtle tabular-nums">
								Transition {formatGameTimeFn(start)}–{formatGameTimeFn(timeOfDayMs)}
							</span>
						) : null}
					</StudioCollectionOption>
				);
			}}
			onSelectedIndexChangeFn={(entry) => {
				// Create sorts the new phase and selects it before the shared append notification.
				if (entry < phases.length) setSelectedIndexFn(entry);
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
				return (
					<AtmospherePhaseFields
						phase={phase}
						lighting={value}
						referenced={referencedPhaseUids?.has(phase.uid) === true}
						issues={readStudioFormValidationIssuesFn(validationIssues, [
							"lighting",
							"phases",
							entry,
						])}
						createError={creation.error}
						transitionFocusAttempt={
							focus?.transition === true && focus.index === entry
								? submission?.attempt
								: undefined
						}
						onChangeFn={changePhaseFn}
						onTimeChangeFn={(timeOfDayMs) =>
							placePhaseFn(
								{
									...phase,
									timeOfDayMs,
								},
								entry,
							)
						}
					/>
				);
			}}
		</StudioCollectionPanel>
	);
};
