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
import { resolveLineInputsFx } from "~/production-input/fx/resolveLineInputsFx";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { readItemDetailJobsFx } from "~/item-detail-read/fx/readItemDetailJobsFx";
import { readItemLineStatusesFn } from "~/item-detail-read/fn/readItemLineStatusesFn";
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

const projectInputFn = (input: projectItemLineInputsFn.Input): GameViewSchema.DetailInput =>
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
			({ inputIndex, availableQuantity, ready, paid }) => ({
				type: "materials" as const,
				inputIndex,
				availableQuantity,
				ready,
				paid,
			}),
		)
		.exhaustive();

/** Projects one Line against the same snapshot; only a live Board owner supplies runtime admission. */
const readDetailLineStateFx = Effect.fnUntraced(function* ({
	line,
	runtime,
	owner,
}: {
	readonly line: ProductionLineSchema.Type;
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
	const paid = runtime.jobs.some(
		(job) => job.ownerItemId === owner.id && job.productionUid === line.uid,
	);
	// Available admits a new run; an existing paid Job depends only on Run while.
	const enabled = (paid || availability.active) && runWhile.active;
	const resolvedInputs = yield* resolveLineInputsFx({
		inputs: line.input,
		ownerItemId: owner.id,
		productionUid: line.uid,
		origin,
		subject: owner,
		runtime,
	});
	const inputReadiness = resolvedInputs.map(({ resolution }) => resolution);
	const materialsAvailable = inputReadiness.every(({ ready }) => ready);
	const materialVisualAvailable = materialsAvailable;
	const playReady =
		visible &&
		availability.active &&
		runWhile.active &&
		materialsAvailable &&
		!runtime.jobs.some((job) => job.ownerItemId === owner.id);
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
	statuses,
	activeJobs,
	defaultProductionUid,
}: {
	readonly states: readonly DetailLineState[];
	readonly live?: RuntimeItemSchema.Type;
	readonly item: ItemSchema.Type;
	readonly statuses: readonly readItemLineStatusesFn.Status[];
	readonly activeJobs: readonly JobSchema.Type[];
	readonly defaultProductionUid?: string;
}) => {
	const ownerControllable = live?.location.scope === "board";
	const lines: GameViewSchema.DetailLine[] = [];
	for (const state of states) {
		const line = state.line;
		const status = statuses.find((candidate) => candidate.productionUid === line.uid);
		const job = activeJobs.find((candidate) => candidate.id === status?.jobId);
		const controllable = ownerControllable && state.visible && state.enabled;
		const inputs = projectItemLineInputsFn({
			inputs: line.input,
			readiness: state.inputReadiness,
			paid: activeJobs.some((job) => job.productionUid === line.uid),
			ownerItemUid: item.uid,
		});
		lines.push({
			productionUid: line.uid,
			enabled: state.visible && state.enabled,
			blockingHint: state.blockingHint,
			runtimeMs: state.runtimeMs,
			selectedDefault: line.uid === defaultProductionUid,
			materialVisualAvailable: state.materialVisualAvailable,
			playReady: state.playReady && activeJobs.length === 0,
			controls: {
				canSelectDefault: controllable && item.ui === "production",
				canCancel: controllable && item.ui === "production" && job !== undefined,
			},
			work: {
				status: status?.state ?? "idle",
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
				defaultProductionUid: null,
				defaultLine: null,
				canMake: false,
				lines: [],
			} satisfies GameViewSchema.Detail;
		const { live, retained, item, target } = resolved;
		const productionLines = (item.production?.lines ?? []).filter(
			() => item.ui === "production" || item.ui === "simple-production",
		);
		const states = yield* Effect.forEach(productionLines, (line) =>
			readDetailLineStateFx({
				line,
				runtime,
				owner: live,
			}),
		);
		const defaultLine =
			retained === undefined
				? productionLines.find((line) => line.uid === item.production?.defaultLineUid)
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
		const work =
			live === undefined
				? undefined
				: yield* readItemDetailJobsFx({
						itemId: live.id,
						runtime,
					});
		const statuses = work === undefined ? [] : readItemLineStatusesFn(work);
		const activeJobs =
			live === undefined ? [] : runtime.jobs.filter((job) => job.ownerItemId === live.id);
		const activeJob = activeJobs[0];
		const lines = readDetailLinesFn({
			states: states.filter(
				(state) => displayed.includes(state) || state.line.uid === defaultLine?.uid,
			),
			live,
			item,
			statuses,
			activeJobs,
			defaultProductionUid: defaultLine?.uid,
		});

		const canMake =
			live !== undefined &&
			activeJobs.length === 0 &&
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
			counters: (item.counters ?? []).flatMap((counter) => {
				const state =
					retained === undefined
						? {
								value: counter.initial,
							}
						: retained.counters?.[counter.uid];
				return state === undefined
					? []
					: [
							{
								uid: counter.uid,
								value: state.value,
								min: counter.min,
								max: counter.max,
							},
						];
			}),
			activeJob:
				activeJob === undefined
					? undefined
					: {
							jobId: activeJob.id,
							remainingMs: activeJob.remainingMs,
							durationMs: activeJob.durationMs,
						},
			defaultProductionUid: defaultLine?.uid ?? null,
			defaultLine: lines.find((line) => line.productionUid === defaultLine?.uid) ?? null,
			canMake,
			lines: displayed.flatMap((state) =>
				lines.filter((line) => line.productionUid === state.line.uid),
			),
		} satisfies GameViewSchema.Detail;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});
