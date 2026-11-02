import { Effect, Result } from "effect";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { GameDetailSubject } from "~/game-view/type/GameDetailSubject";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { resolveInfluencedDurationFx } from "~/influence/fx/resolveInfluencedDurationFx";
import { readLineInputAutofillCoverageFx } from "~/production-input/fx/readLineInputAutofillCoverageFx";
import { planLineInputAutofillFx } from "~/production-input/fx/planLineInputAutofillFx";
import { isItemProductionAdmissionOpenFn } from "~/production-job/fn/isItemProductionAdmissionOpenFn";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { assertLineEnqueueConditionsFx } from "~/production-job/fx/assertLineEnqueueConditionsFx";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { resolveJobQueueFx } from "~/production-job/fx/resolveJobQueueFx";
import { readItemDetailQueueFx } from "~/item-detail-read/fx/readItemDetailQueueFx";
import { readItemLineStatusesFn } from "~/item-detail-read/fn/readItemLineStatusesFn";
import { readItemLineInputsFx } from "~/item-detail-read/fx/readItemLineInputsFx";
import { readItemReactionsFx } from "~/item-detail-read/fx/readItemReactionsFx";
import { readGameItemMaterialFx } from "~/game-view/fx/readGameItemMaterialFx";

const readRuleHintFn = (value: evaluateConditionFx.Result): GameViewSchema.RuleHint | undefined =>
	value.hint === undefined
		? undefined
		: {
				hint: value.hint,
				ruleSetUid: value.ruleSetUid,
				hintField: value.hintField,
			};

const readBlockingHintFn = ({
	gate,
	visible,
}: {
	readonly gate: evaluateConditionGateFx.Result;
	readonly visible: boolean;
}): GameViewSchema.RuleHint | undefined =>
	!visible || gate.active ? undefined : readRuleHintFn(gate.veto.active ? gate.veto : gate.allow);

const projectInputFn = (
	input: readItemLineInputsFx.Input,
	controllable: boolean,
): GameViewSchema.DetailInput =>
	match(input)
		.with(
			{
				type: "counter",
			},
			({ inputIndex, available, ready, paid }) => ({
				type: "counter" as const,
				inputIndex,
				available,
				ready,
				paid,
			}),
		)
		.with(
			{
				type: "materials",
			},
			({
				inputIndex,
				filled,
				available,
				availableQuantity,
				committed,
				canWithdraw,
				canAutofill,
				clock,
			}) => ({
				type: "materials" as const,
				inputIndex,
				filled,
				available,
				availableQuantity,
				committed,
				canWithdraw: controllable && canWithdraw,
				canAutofill: controllable && canAutofill,
				clock,
			}),
		)
		.exhaustive();

const projectReactionFn = (reaction: readItemReactionsFx.Reaction): GameViewSchema.Reaction => ({
	uid: reaction.uid,
	status: reaction.status,
	observation:
		reaction.observation === undefined
			? undefined
			: {
					active: reaction.observation.active,
					hint: readRuleHintFn(reaction.observation),
				},
	candidates: reaction.candidates.map(({ line, requirements }) => ({
		executionUid: line.uid,
		lineUid: line.lineUid,
		requirementsMet: requirements === undefined ? undefined : requirements.plan !== undefined,
		blockingHint:
			requirements === undefined
				? undefined
				: readBlockingHintFn({
						gate: requirements.availability,
						visible: true,
					}),
		inputs:
			requirements?.input.map(
				({ resolution }, inputIndex): GameViewSchema.ReactionInput =>
					match(resolution)
						.with(
							{
								type: "materials",
							},
							({ storedQuantity, ready }) => ({
								type: "materials" as const,
								inputIndex,
								storedQuantity,
								ready,
							}),
						)
						.with(
							{
								type: "counter",
							},
							({ available, ready }) => ({
								type: "counter" as const,
								inputIndex,
								available,
								ready,
							}),
						)
						.exhaustive(),
			) ?? [],
	})),
});

/** Projects one Line against the same snapshot; only a live Board owner supplies runtime admission. */
const readDetailLineStateFx = Effect.fn("readDetailLineStateFx")(function* ({
	line,
	runtime,
	owner,
}: {
	readonly line: Extract<
		ItemLineUse,
		{
			type: "production";
		}
	>;
	readonly runtime: RuntimeSchema.Type;
	readonly owner?: RuntimeItemSchema.Type;
}) {
	// A definition preview lists recipes without inventing a live origin or subject.
	if (owner === undefined)
		return {
			line,
			runtimeMs: line.runtimeMs,
			visible: true,
			enabled: false,
			blockingHint: undefined,
			materialVisualAvailable: false,
			queueReady: false,
			playReady: false,
		};
	const { origin } = yield* readItemPhysicalContextFx({
		item: owner,
		runtime,
	});
	const visibility = yield* evaluateConditionGateFx({
		definitions: owner.item,
		allow: line.show,
		veto: line.hide,
		origin,
		subjectItemId: owner.id,
		runtime,
	});
	const visible = visibility.active;
	if (owner.location.scope !== "board")
		return {
			line,
			runtimeMs: line.runtimeMs,
			visible,
			enabled: false,
			blockingHint: undefined,
			materialVisualAvailable: false,
			queueReady: false,
			playReady: false,
		};
	const availability = yield* evaluateConditionGateFx({
		definitions: owner.item,
		allow: line.enable,
		veto: line.disable,
		origin,
		subjectItemId: owner.id,
		runtime,
	});
	const runtimeMs = yield* resolveInfluencedDurationFx({
		definitions: owner.item,
		durationMs: line.runtimeMs,
		influenceUids: line.influences ?? [],
		runtime,
		origin,
		subjectItemId: owner.id,
	});
	const enabled = availability.active;
	const hasMaterialInput = line.input.length > 0;
	const inspectMaterials = visible && enabled && hasMaterialInput;
	const materialsAvailable = inspectMaterials
		? (yield* readLineInputAutofillCoverageFx({
				ownerItemId: owner.id,
				executionUid: line.uid,
				runtime,
			})).type === "complete"
		: false;
	const materialVisualAvailable =
		// Own outbound claims keep the tint stable; only settled material admits a start.
		materialsAvailable ||
		(inspectMaterials
			? (yield* planLineInputAutofillFx({
					ownerItemId: owner.id,
					executionUid: line.uid,
					runtime,
				})).remainingMissingQuantity === 0
			: false);
	let queueReady = false;
	let playReady = false;
	const productionAdmissionOpen = visible && enabled && isItemProductionAdmissionOpenFn(owner);
	if (productionAdmissionOpen) {
		const start = yield* resolveLineStartFx({
			ownerItemId: owner.id,
			executionUid: line.uid,
			runtime,
		});
		if (start.queue.available) {
			queueReady = Result.isSuccess(
				yield* Effect.result(
					assertLineEnqueueConditionsFx({
						resolution: start,
					}),
				),
			);
		}
		playReady = queueReady && (!hasMaterialInput || materialsAvailable);
	}
	return {
		line,
		runtimeMs,
		blockingHint: readBlockingHintFn({
			gate: availability,
			visible,
		}),
		visible,
		enabled,
		materialVisualAvailable,
		queueReady,
		playReady,
	};
});

interface DetailLineState {
	readonly line: Extract<
		ItemLineUse,
		{
			type: "production";
		}
	>;
	readonly runtimeMs: number | undefined;
	readonly visible: boolean;
	readonly enabled: boolean;
	readonly blockingHint?: GameViewSchema.RuleHint;
	readonly materialVisualAvailable: boolean;
	readonly queueReady: boolean;
	readonly playReady: boolean;
}

const readDetailLinesFx = Effect.fnUntraced(function* ({
	states,
	live,
	item,
	runtime,
	statuses,
	activeJobs,
	defaultExecutionUid,
}: {
	readonly states: readonly DetailLineState[];
	readonly live?: RuntimeItemSchema.Type;
	readonly item: ItemSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly statuses: readonly readItemLineStatusesFn.Status[];
	readonly activeJobs: readonly JobSchema.Type[];
	readonly defaultExecutionUid?: string;
}) {
	const ownerControllable = live?.location.scope === "board";
	const lines: GameViewSchema.DetailLine[] = [];
	for (const state of states) {
		const line = state.line;
		const status = statuses.find(
			(candidate) =>
				candidate.executionUid === line.uid && candidate.lineUid === line.lineUid,
		);
		const job = activeJobs.find((candidate) => candidate.id === status?.jobId);
		const requests =
			live === undefined
				? []
				: runtime.jobQueue.filter(
						(request) =>
							request.ownerItemId === live.id && request.executionUid === line.uid,
					);
		const controllable = ownerControllable && state.visible && state.enabled;
		const inputs = yield* readItemLineInputsFx({
			ownerItemId: live?.id,
			ownerItemUid: item.uid,
			line,
			runtime,
		});
		lines.push({
			executionUid: line.uid,
			productionUid: line.sourceUid,
			lineUid: line.lineUid,
			enabled: state.visible && state.enabled,
			blockingHint: state.blockingHint,
			runtimeMs: state.runtimeMs ?? null,
			selectedDefault: line.uid === defaultExecutionUid,
			materialVisualAvailable: state.materialVisualAvailable,
			queueReady: state.queueReady,
			playReady: state.playReady && activeJobs.length === 0,
			controls: {
				canSelectDefault: controllable && item.ui === "production",
				canCancel: controllable && item.ui === "production" && job !== undefined,
				canClear: controllable && requests.length > 0,
				canRemoveLast: controllable && requests.length > 0,
			},
			work: {
				status: status?.state ?? "idle",
				queuedCount: requests.length,
				jobId: job?.id,
				firstQueueRequestId: requests[0]?.id,
				lastQueueRequestId: requests.at(-1)?.id,
				remainingMs: job?.remainingMs,
				durationMs: job?.durationMs,
			},
			inputs: inputs.map((input) => projectInputFn(input, controllable)),
		});
	}
	return lines;
});

/** A detached accepted Job keeps its captured input buckets after its authored Production use disappears. */
const readDetachedJobsFx = Effect.fnUntraced(function* ({
	live,
	item,
	runtime,
	statuses,
	activeJobs,
	productionLines,
}: {
	readonly live?: RuntimeItemSchema.Type;
	readonly item: ItemSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly statuses: readonly readItemLineStatusesFn.Status[];
	readonly activeJobs: readonly JobSchema.Type[];
	readonly productionLines: readonly ItemLineUse[];
}) {
	const detachedJobs: GameViewSchema.DetachedJob[] = [];
	if (live !== undefined && item.ui === "production") {
		for (const job of activeJobs) {
			if (
				productionLines.some(
					(line) => line.uid === job.executionUid && line.lineUid === job.lineUid,
				)
			)
				continue;
			const line = item.lines.find(({ uid }) => uid === job.lineUid);
			if (line === undefined) continue;
			const enabled =
				live.location.scope === "board" &&
				(yield* evaluateConditionGateFx({
					definitions: item,
					allow: line.enable,
					veto: line.disable,
					origin: live.location,
					subjectItemId: live.id,
					runtime,
				})).active;
			const inputs = yield* readItemLineInputsFx({
				ownerItemId: live.id,
				ownerItemUid: item.uid,
				line: {
					uid: job.executionUid,
					lineUid: job.lineUid,
					input: line.input,
				},
				runtime,
			});
			detachedJobs.push({
				jobId: job.id,
				executionUid: job.executionUid,
				lineUid: job.lineUid,
				durationMs: job.durationMs,
				remainingMs: job.remainingMs,
				status: statuses.find((status) => status.jobId === job.id)?.state ?? "paused",
				ruleDisabled: !enabled,
				canCancel: enabled,
				inputs: inputs.map((input) => projectInputFn(input, false)),
			});
		}
	}
	return detachedJobs;
});

/** The publication boundary evaluates one complete Detail from one pinned canonical snapshot. */
export const readGameDetailViewFx = Effect.fn("readGameDetailViewFx")(function* ({
	runtime,
	watchId,
	subject,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly watchId: number;
	readonly subject: GameDetailSubject;
}) {
	return yield* Effect.gen(function* () {
		const config = yield* GameConfigFx;
		const live =
			subject.kind === "instance"
				? runtime.items.find(({ id }) => id === subject.itemId)
				: undefined;
		const retained = subject.kind === "removed" ? subject.snapshot : live;
		const item =
			subject.kind === "definition" ? config.itemById.get(subject.itemUid) : retained?.item;
		if (item === undefined)
			return {
				watchId,
				target: {
					kind: "unavailable",
				},
				materialUid: null,
				counters: [],
				defaultExecutionUid: null,
				defaultLine: null,
				canMake: false,
				lines: [],
				detachedJobs: [],
				reactions: [],
			} satisfies GameViewSchema.Detail;
		const target: GameViewSchema.DetailTarget = match(subject)
			.with(
				{
					kind: "definition",
				},
				({ itemUid }) => ({
					kind: "definition" as const,
					itemUid,
				}),
			)
			.with(
				{
					kind: "removed",
				},
				({ snapshot, removedAtSequence }) => ({
					kind: "removed" as const,
					itemId: snapshot.id,
					itemUid: snapshot.item.uid,
					removedAtSequence,
				}),
			)
			.with(
				{
					kind: "instance",
				},
				() =>
					live === undefined
						? {
								kind: "unavailable" as const,
							}
						: {
								kind: "live" as const,
								itemId: live.id,
								itemUid: live.item.uid,
								revision: live.revision,
							},
			)
			.exhaustive();
		const productionLines = readItemLineUsesFn({
			item,
		})
			.filter((line) => line.type === "production")
			.filter(() => item.ui === "production" || item.ui === "simple-production");
		const states = yield* Effect.forEach(productionLines, (line) =>
			readDetailLineStateFx({
				line,
				runtime,
				owner: live,
			}),
		);
		const defaultLine =
			retained === undefined
				? productionLines.find((line) => line.default)
				: readEffectiveLineFn({
						ownerItemId: retained.id,
						ownerItem: item,
						runtime,
					});
		const displayed = states
			.filter(
				(state) =>
					state.visible &&
					(item.ui === "production" || state.line.uid === defaultLine?.uid),
			)
			.sort((a, b) => Number(b.enabled) - Number(a.enabled));
		const queue =
			live === undefined
				? undefined
				: yield* readItemDetailQueueFx({
						itemId: live.id,
						runtime,
					});
		const statuses = queue === undefined ? [] : readItemLineStatusesFn(queue);
		const activeJobs =
			live === undefined ? [] : runtime.jobs.filter((job) => job.ownerItemId === live.id);
		const activeJob = activeJobs[0];
		const lines = yield* readDetailLinesFx({
			states: states.filter(
				(state) => displayed.includes(state) || state.line.uid === defaultLine?.uid,
			),
			live,
			item,
			runtime,
			statuses,
			activeJobs,
			defaultExecutionUid: defaultLine?.uid,
		});
		const detachedJobs = yield* readDetachedJobsFx({
			live,
			item,
			runtime,
			statuses,
			activeJobs,
			productionLines,
		});
		const canMake =
			live?.location.scope === "board" && displayed.length > 0
				? (yield* resolveJobQueueFx({
						runtime,
						owner: live,
					})).available
				: false;
		const reactions =
			item.ui === "reaction"
				? yield* readItemReactionsFx({
						item,
						owner: live,
						runtime,
					})
				: [];
		const lifetimeDurationMs = item.lifetime?.durationMs;
		return {
			watchId,
			target,
			materialUid: yield* readGameItemMaterialFx({
				item,
				subject:
					live === undefined
						? undefined
						: {
								item: live,
								runtime,
							},
			}),
			counters: (item.counters ?? []).flatMap((counter) => {
				const state =
					retained === undefined
						? {
								value: counter.initial,
								min: counter.min,
								max: counter.max,
							}
						: retained.counters?.[counter.uid];
				return state === undefined
					? []
					: [
							{
								uid: counter.uid,
								value: state.value,
								min: state.min,
								max: state.max,
							},
						];
			}),
			lifetime:
				lifetimeDurationMs === undefined
					? undefined
					: {
							remainingMs:
								retained?.schedule?.remainingDurationMs ?? lifetimeDurationMs,
							totalMs: lifetimeDurationMs,
						},
			interval:
				live === undefined || item.interval === undefined
					? undefined
					: {
							remainingMs:
								live.schedule?.remainingIntervalMs ?? item.interval.intervalMs,
							durationMs: item.interval.intervalMs,
						},
			activeJob:
				activeJob === undefined
					? undefined
					: {
							jobId: activeJob.id,
							remainingMs: activeJob.remainingMs,
							durationMs: activeJob.durationMs,
						},
			defaultExecutionUid: defaultLine?.uid ?? null,
			defaultLine: lines.find((line) => line.executionUid === defaultLine?.uid) ?? null,
			canMake,
			lines: displayed.flatMap((state) =>
				lines.filter((line) => line.executionUid === state.line.uid),
			),
			detachedJobs,
			reactions: reactions.map(projectReactionFn),
		} satisfies GameViewSchema.Detail;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});
