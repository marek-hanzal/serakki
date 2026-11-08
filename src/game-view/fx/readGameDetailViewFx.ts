import { isItemAvailableFn } from "~/game-runtime/fn/isItemAvailableFn";
import type { InputRun } from "~/production-input/type/InputRun";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { Effect } from "effect";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { GameDetailSubject } from "~/game-view/type/GameDetailSubject";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { resolveQueryMaterialInputsFn } from "~/production-input/fn/resolveQueryMaterialInputsFn";
import { readActionLineFn } from "~/production/fn/readActionLineFn";
import { readActiveJobStatusFn } from "~/production-job/fn/readActiveJobStatusFn";
import { projectItemLineInputsFn } from "~/item-detail-read/fn/projectItemLineInputsFn";
import { readGameItemMaterialFx } from "~/game-view/fx/readGameItemMaterialFx";

const readRuleHintFn = (value: evaluateConditionFx.Result): GameViewSchema.RuleHint | undefined =>
	value.hint === undefined
		? undefined
		: {
				hint: value.hint,
				conditionUid: value.conditionUid,
			};

const readBlockingHintFn = ({
	gate,
	visible,
}: {
	readonly gate: evaluateConditionGateFx.Result;
	readonly visible: boolean;
}): GameViewSchema.RuleHint | undefined =>
	!visible || gate.active ? undefined : readRuleHintFn(gate);

const projectInputFn = ({
	inputIndex,
	availableQuantity,
	ready,
	paid,
}: projectItemLineInputsFn.Input): GameViewSchema.DetailInput => ({
	inputIndex,
	availableQuantity,
	ready,
	paid,
});

/** Projects one Line against the same snapshot; only a live Board owner supplies runtime admission. */
const readDetailLineStateFx = Effect.fnUntraced(function* ({
	line,
	runtime,
	owner,
	activeJob,
}: {
	readonly line: ProductionLineSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly owner?: RuntimeItemSchema.Type;
	readonly activeJob?: JobSchema.Type;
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
			playReady: false,
		};
	const origin = owner.location;
	const visibility = yield* evaluateConditionGateFx({
		definitions: owner.item,
		conditionUid: line.visible,
		explain: false,
		origin,
		subject: owner,
		subjectItemId: owner.id,
		runtime,
	});
	const visible = visibility.active;
	const availability = yield* evaluateConditionGateFx({
		definitions: owner.item,
		conditionUid: line.available,
		origin,
		subject: owner,
		subjectItemId: owner.id,
		runtime,
	});
	const runWhile = yield* evaluateConditionGateFx({
		definitions: owner.item,
		conditionUid: line.runWhile,
		origin,
		subject: owner,
		subjectItemId: owner.id,
		runtime,
	});
	const runtimeMs = line.runtimeMs;
	const paid = activeJob?.productionUid === line.uid;
	// Available admits a new run; an existing paid Job depends only on Run while.
	const enabled = (paid || availability.active) && runWhile.active;
	// Hidden Production lines publish no material values; hidden Action controls still do.
	const resolvedInputs =
		!visible && owner.item.ui === "production"
			? []
			: resolveQueryMaterialInputsFn({
					inputs: line.input,
					ownerItemId: owner.id,
					origin,
					runtime,
				});
	const inputReadiness = resolvedInputs.map(({ resolution }) => resolution);
	const materialsAvailable = inputReadiness.every(({ ready }) => ready);
	const materialVisualAvailable = materialsAvailable;
	const playReady =
		isItemAvailableFn(owner) &&
		visible &&
		availability.active &&
		runWhile.active &&
		materialsAvailable &&
		activeJob === undefined;
	return {
		line,
		runtimeMs,
		blockingHint: readBlockingHintFn({
			gate: !paid && !availability.active ? availability : runWhile,
			visible,
		}),
		visible,
		enabled,
		materialVisualAvailable,
		playReady,
		inputReadiness,
	};
});

interface DetailLineState {
	readonly line: ProductionLineSchema.Type;
	readonly runtimeMs: number;
	readonly visible: boolean;
	readonly enabled: boolean;
	readonly blockingHint?: GameViewSchema.RuleHint;
	readonly materialVisualAvailable: boolean;
	readonly playReady: boolean;
	readonly inputReadiness?: readonly InputRun.Resolution["resolution"][];
}

const readDetailLinesFn = ({
	states,
	live,
	item,
	activeJob,
}: {
	readonly states: readonly DetailLineState[];
	readonly live?: RuntimeItemSchema.Type;
	readonly item: ItemSchema.Type;
	readonly activeJob?: JobSchema.Type;
}) => {
	const ownerControllable = live !== undefined && isItemAvailableFn(live);
	const lines: GameViewSchema.DetailLine[] = [];
	for (const state of states) {
		const line = state.line;
		const paidJob = activeJob?.productionUid === line.uid ? activeJob : undefined;
		const job = state.visible ? paidJob : undefined;
		const controllable = ownerControllable && state.visible && state.enabled;
		const inputs = projectItemLineInputsFn({
			inputs: line.input,
			readiness: state.inputReadiness,
			paid: paidJob !== undefined,
		});
		lines.push({
			productionUid: line.uid,
			enabled: ownerControllable && state.visible && state.enabled,
			blockingHint: state.blockingHint,
			runtimeMs: state.runtimeMs,
			materialVisualAvailable: state.materialVisualAvailable,
			playReady: state.playReady,
			controls: {
				canCancel: controllable && item.ui === "production" && job !== undefined,
			},
			work: {
				status:
					job === undefined
						? "idle"
						: readActiveJobStatusFn({
								remainingMs: job.remainingMs,
								runnable: state.enabled,
							}),
				jobId: job?.id,
				remainingMs: job?.remainingMs,
				durationMs: job?.durationMs,
			},
			inputs: inputs.map(projectInputFn),
		});
	}
	return lines;
};

export const readGameDetailViewFx = Effect.fnUntraced(function* ({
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
		const resolved = match(subject)
			.returnType<
				| {
						readonly live: RuntimeItemSchema.Type | undefined;
						readonly retained: RuntimeItemSchema.Type | undefined;
						readonly item: ItemSchema.Type;
						readonly target: GameViewSchema.DetailTarget;
				  }
				| undefined
			>()
			.with(
				{
					kind: "definition",
				},
				({ itemUid }) => {
					const item = config.itemById.get(itemUid);
					if (item === undefined) return undefined;
					return {
						live: undefined,
						retained: undefined,
						item,
						target: {
							kind: "definition",
							itemUid,
						},
					};
				},
			)
			.with(
				{
					kind: "removed",
				},
				({ snapshot, removedAtSequence }) => {
					const item = snapshot?.item;
					if (item === undefined) return undefined;
					return {
						live: undefined,
						retained: snapshot,
						item,
						target: {
							kind: "removed",
							itemId: snapshot.id,
							itemUid: item.uid,
							removedAtSequence,
						},
					};
				},
			)
			.with(
				{
					kind: "instance",
				},
				({ itemId }) => {
					const live = runtime.items.find(({ id }) => id === itemId);
					const item = live?.item;
					if (live === undefined || item === undefined) return undefined;
					return {
						live,
						retained: live,
						item,
						target: {
							kind: "live",
							itemId: live.id,
							itemUid: item.uid,
						},
					};
				},
			)
			.exhaustive();
		if (resolved === undefined)
			return {
				watchId,
				target: {
					kind: "unavailable",
				},
				materialUid: null,
				counters: [],
				actionLine: null,
				canMake: false,
				lines: [],
			} satisfies GameViewSchema.Detail;
		const { live, retained, item, target } = resolved;
		const activeJob =
			live === undefined
				? undefined
				: runtime.jobs.find((job) => job.ownerItemId === live.id);
		const productionLines = (item.production?.lines ?? []).filter(
			() => item.ui === "production" || item.ui === "action",
		);
		const states = yield* Effect.forEach(productionLines, (line) =>
			readDetailLineStateFx({
				line,
				runtime,
				owner: live,
				activeJob,
			}),
		);
		const actionLine =
			item.ui === "action"
				? readActionLineFn({
						item,
					})
				: undefined;
		const displayed = states
			.filter(
				(state) =>
					state.visible &&
					(item.ui === "production" || state.line.uid === actionLine?.uid),
			)
			.sort((a, b) => Number(b.enabled) - Number(a.enabled));
		const lines = readDetailLinesFn({
			// The sole Action recipe retains its hidden Detail value; Production uses display order.
			states: actionLine === undefined ? displayed : states,
			live,
			item,
			activeJob,
		});

		const canMake =
			live !== undefined &&
			activeJob === undefined &&
			displayed.some((state) => state.playReady);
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
			counters:
				retained === undefined
					? (item.counters ?? []).map((counter) => ({
							uid: counter.uid,
							value: counter.initial,
							min: counter.min,
							max: counter.max,
						}))
					: Object.entries(retained.counters ?? {}).map(([uid, counter]) => ({
							uid,
							value: counter.value,
							min: counter.min,
							max: counter.max,
						})),
			activeJob:
				activeJob === undefined
					? undefined
					: {
							jobId: activeJob.id,
							remainingMs: activeJob.remainingMs,
							durationMs: activeJob.durationMs,
						},
			actionLine: actionLine === undefined ? null : (lines[0] ?? null),
			canMake,
			lines: actionLine !== undefined && displayed.length === 0 ? [] : lines,
		} satisfies GameViewSchema.Detail;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});
