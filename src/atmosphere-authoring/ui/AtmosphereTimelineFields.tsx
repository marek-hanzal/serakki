import { Effect } from "effect";
import { Clock } from "lucide-react";
import { useState } from "react";
import { match } from "ts-pattern";
import { StudioFormDetailPanel } from "~/studio-control/ui/StudioFormDetailPanel";
import { StudioPanelOpenButton } from "~/studio-control/ui/StudioPanelOpenButton";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { AtmosphereLightingFields } from "~/atmosphere-authoring/ui/AtmosphereLightingFields";
import { AtmospherePreview } from "~/atmosphere-authoring/ui/AtmospherePreview";
import { AtmospherePointDetail } from "~/atmosphere-authoring/ui/AtmospherePointDetail";
import { AtmosphereSweepFields } from "~/atmosphere-authoring/ui/AtmosphereSweepFields";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereTimelineFrameSchema } from "~/atmosphere/schema/AtmosphereTimelineFrameSchema";
import { formatGameTimeFn } from "~/game-time/fn/formatGameTimeFn";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { StudioTimeInput } from "~/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";

const readIncomingGapFn = (time: number, previousTime: number) =>
	Math.round(((time - previousTime + 1440) % 1440) * 10000) / 10000;

const readBlendErrorFn = (frames: readonly AtmosphereTimelineFrameSchema.Type[], index: number) => {
	const point = frames[index];
	const previous = frames.at(index - 1);
	if (frames.length < 2 || point === undefined || previous === undefined) return undefined;
	const duration = point.blend.duration;
	if (!Number.isFinite(duration)) return "Enter a transition duration in HH:mm.";
	const gap = readIncomingGapFn(point.time, previous.time);
	return duration > gap
		? `The transition must fit between ${formatGameTimeFn(previous.time)} and ${formatGameTimeFn(point.time)}.`
		: undefined;
};

const canInsertPointFn = (frames: readonly AtmosphereTimelineFrameSchema.Type[], time: number) => {
	if (frames.some((point) => point.time === time)) return false;
	if (frames.length < 2) return true;
	const next = frames.find((point) => point.time > time) ?? frames[0];
	return next.blend.duration <= readIncomingGapFn(next.time, time);
};

const clearIncomingBlendFn = (point: AtmosphereTimelineFrameSchema.Type) => ({
	...point,
	blend: {
		...point.blend,
		duration: 0,
	},
});

const readAddTimeFn = (frames: readonly AtmosphereTimelineFrameSchema.Type[], start: number) => {
	for (let offset = 0; offset < 1440; offset += 1) {
		const time = (Math.ceil(start) + offset) % 1440;
		if (canInsertPointFn(frames, time)) return time;
	}
	return undefined;
};

/** The shared Studio collection owns list and detail navigation. */
export const AtmosphereTimelineFields = ({
	value,
	initialPointUid,
	onChangeFn,
	onPointSelectFn,
	referencedPointUids,
	validationIssues = [],
}: {
	readonly value: AtmosphereLightingSchema.Type;
	readonly initialPointUid?: string;
	readonly onChangeFn?: (value: AtmosphereLightingSchema.Type) => void;
	readonly onPointSelectFn?: (uid: string | undefined) => void;
	readonly referencedPointUids?: ReadonlySet<string>;
	readonly validationIssues?: readonly StudioFormValidationIssue[];
}) => {
	const { frames } = value;
	const initialIndex = frames.findIndex(({ uid }) => uid === initialPointUid);
	const [selectedIndex, setSelectedIndexFn] = useState(Math.max(0, initialIndex));
	const [timeError, setTimeErrorFn] = useState<string>();
	const [durationError, setDurationErrorFn] = useState<string>();
	const index = Math.max(0, Math.min(selectedIndex, frames.length - 1));
	const addTime =
		onChangeFn === undefined ? undefined : readAddTimeFn(frames, frames[index]?.time ?? 720);
	const changeFramesFn = (next: AtmosphereTimelineFrameSchema.Type[]) =>
		onChangeFn?.({
			...value,
			frames: next,
		});
	const selectPointFn = (nextIndex: number) => {
		setTimeErrorFn(undefined);
		setDurationErrorFn(undefined);
		setSelectedIndexFn(nextIndex);
	};
	const placePointFn = (
		replacement: AtmosphereTimelineFrameSchema.Type,
		replacedIndex: number,
	) => {
		const remaining = frames.filter((_, frameIndex) => frameIndex !== replacedIndex);
		const [only] = remaining;
		// An all-day appearance had no incoming blend to carry into a new cycle.
		if (remaining.length === 1 && frames.length === 1 && only !== undefined)
			remaining[0] = clearIncomingBlendFn(only);
		const next = [
			...remaining,
			replacement,
		].sort((a, b) => a.time - b.time);
		const invalid = next.find(
			(_, frameIndex) => readBlendErrorFn(next, frameIndex) !== undefined,
		);
		if (invalid !== undefined) {
			setTimeErrorFn(
				`Shorten the transition into ${formatGameTimeFn(invalid.time)} before moving this point.`,
			);
			return;
		}
		selectPointFn(next.indexOf(replacement));
		onPointSelectFn?.(replacement.uid);
		changeFramesFn(next);
	};
	const addPointFn = () => {
		const preset = DefaultAtmosphereLighting.frames.find(({ time }) => time === 720);
		const frame = frames[index]?.frame ?? preset?.frame;
		if (addTime === undefined || frame === undefined) return;
		placePointFn(
			{
				uid: RendererRuntime.runSync(
					Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
				),
				title: "",
				time: addTime,
				frame: structuredClone(frame),
				blend: {
					duration: 0,
					angle: null,
					irregularity: 0,
				},
			},
			-1,
		);
	};
	const removePointFn = (removedIndex: number) => {
		const next = frames.filter((_, frameIndex) => frameIndex !== removedIndex);
		// The remaining appearance is constant. Its old incoming blend has lost its source.
		const [only] = next;
		if (next.length === 1 && only !== undefined) next[0] = clearIncomingBlendFn(only);
		if (removedIndex === index) onPointSelectFn?.(undefined);
		changeFramesFn(next);
	};
	const changePointFn = (replacement: AtmosphereTimelineFrameSchema.Type) =>
		changeFramesFn(
			frames.map((point) => (point.uid === replacement.uid ? replacement : point)),
		);
	const pointLabelFn = (entry: number) => {
		const point = frames[entry];
		const schedule = frames.length === 1 ? "All day" : formatGameTimeFn(point.time);
		return `${point.title.trim() || "Untitled point"} · ${schedule}`;
	};

	return (
		<StudioCollectionSelector
			dataUi="AtmospherePoints"
			label="Points"
			count={frames.length}
			panel={{
				root: true,
				title: "Points",
				entryTitle: "Point",
				entryTitleFn: pointLabelFn,
				createLabel: onChangeFn === undefined ? undefined : "Create point",
				icon: Clock,
				initialOpen: initialIndex >= 0,
			}}
			addChoiceTitle={
				addTime === undefined
					? "Shorten a transition to make room for a point"
					: `Create point at ${formatGameTimeFn(addTime)}`
			}
			selectedIndex={index}
			itemKeyFn={(entry) => frames[entry].uid}
			itemLabelFn={pointLabelFn}
			renderItemContentFn={(entry, label) => {
				const { time, blend } = frames[entry];
				const start =
					(Math.round((time - blend.duration + 1440) * 10000) % 14400000) / 10000;
				return (
					<StudioCollectionOption label={label}>
						{frames.length > 1 && blend.duration > 0 ? (
							<span className="text-xs text-subtle tabular-nums">
								Transition {formatGameTimeFn(start)}–{formatGameTimeFn(time)}
							</span>
						) : null}
					</StudioCollectionOption>
				);
			}}
			onSelectedIndexChangeFn={(entry) => {
				// Create sorts the new point and selects it before the shared append notification.
				if (entry < frames.length) selectPointFn(entry);
			}}
			onEntrySelectFn={(entry) => onPointSelectFn?.(frames[entry].uid)}
			onAddFn={addTime === undefined ? undefined : addPointFn}
			onRemoveFn={onChangeFn === undefined ? undefined : removePointFn}
			removeDisabledFn={(entry) => referencedPointUids?.has(frames[entry].uid) === true}
		>
			{(entry) => {
				const point = frames[entry];
				if (onChangeFn === undefined)
					return (
						<AtmospherePointDetail
							point={point}
							lighting={value}
						/>
					);
				const blendError = durationError ?? readBlendErrorFn(frames, entry);
				return (
					<div className="grid gap-6">
						<div className={frames.length > 1 ? "grid grid-cols-2 gap-4" : undefined}>
							<StudioTextControl
								label="Name"
								value={point.title}
								description={
									referencedPointUids?.has(point.uid)
										? "Remove the Rules that reference this point before deleting it."
										: undefined
								}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"lighting",
									"frames",
									entry,
									"title",
								)}
								onChangeFn={(title) =>
									changePointFn({
										...point,
										title,
									})
								}
							/>
							{frames.length > 1 ? (
								<StudioValueField
									label="Point time"
									error={timeError}
								>
									<StudioTimeInput
										dataUi="AtmospherePointTime"
										title="Point time"
										time={point.time}
										invalid={timeError !== undefined}
										onCommitFn={(time) => {
											if (time === point.time) {
												setTimeErrorFn(undefined);
												return;
											}
											if (frames.some((other) => other.time === time)) {
												setTimeErrorFn(
													"Another point already uses this time.",
												);
												return;
											}
											placePointFn(
												{
													...point,
													time,
												},
												entry,
											);
										}}
									/>
								</StudioValueField>
							) : null}
						</div>
						{frames.length > 1 ? (
							<StudioFormDetailPanel
								title="Transition"
								icon={Clock}
								selectionKey={point.uid}
								triggerFn={(openFn) => (
									<StudioPanelOpenButton
										data-action="open atmosphere transition"
										label="Transition"
										summary={match(point.blend)
											.with(
												{
													duration: 0,
												},
												() => "Instant change",
											)
											.with(
												{
													angle: null,
												},
												({ duration }) =>
													`${formatGameTimeFn(duration)} · Even transition`,
											)
											.otherwise(
												({ duration }) =>
													`${formatGameTimeFn(duration)} · Travelling front`,
											)}
										icon={Clock}
										onOpenFn={openFn}
									/>
								)}
							>
								{() => (
									<>
										<StudioValueField
											label="Transition duration"
											description="The Board blends from the previous appearance over this duration. The blend ends at Point time, when the whole Board shows the new appearance."
											error={blendError}
										>
											<StudioTimeInput
												dataUi="AtmosphereBlendDuration"
												kind="duration"
												title="Transition duration"
												time={point.blend.duration}
												invalid={blendError !== undefined}
												onCommitFn={(duration) => {
													const replacement = {
														...point,
														blend: {
															...point.blend,
															duration,
														},
													};
													const error = readBlendErrorFn(
														frames.map((frame, frameIndex) =>
															frameIndex === entry
																? replacement
																: frame,
														),
														entry,
													);
													setDurationErrorFn(error);
													if (error === undefined)
														changePointFn(replacement);
												}}
											/>
										</StudioValueField>
										{point.blend.duration > 0 ? (
											<AtmosphereSweepFields
												value={point.blend}
												onChangeFn={(blend) =>
													changePointFn({
														...point,
														blend,
													})
												}
											/>
										) : null}
									</>
								)}
							</StudioFormDetailPanel>
						) : null}
						<AtmosphereLightingFields
							value={point.frame}
							pointPreview={
								<AtmospherePreview
									time={point.time}
									lighting={{
										...value,
										frames: [
											{
												...point,
												title: "Preview",
											},
										],
									}}
								/>
							}
							onChangeFn={(frame) =>
								changePointFn({
									...point,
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
