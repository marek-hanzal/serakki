import { Clock, Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { createTestEngineExecutionFx } from "~test/engine-worker/support/createTestEngineExecutionFx";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { inspectWorldFx } from "~test/engine-worker/support/inspectWorldFx";

export const createSessionConfigFn = (runtimeMs = 200) =>
	GameConfigSchema.parse({
		meta: {
			id: "game:session",
			title: "Session",
			defaultSpaceSize: {
				width: 4,
				height: 2,
			},
		},
		groups: [],
		counters: [],
		cursors: {},
		resources: {
			hero: 60,
		},
		materials: [
			createTestMaterial(40, 50, "session:material"),
		],
		atmospheres: [
			{
				uid: 20,
				title: "Day",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		spaces: [
			{
				uid: 10,
				title: "Home",
				atmosphereUid: 20,
				width: 4,
				height: 2,
				board: [
					{
						itemUid: 1,
						x: 0,
						y: 0,
					},
				],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: 10,
			initialSpaceUids: [
				10,
			],
		},
		items: {
			1: {
				uid: 1,
				title: "Producer",
				ui: "production",
				trigger: "open",
				artwork: {
					scale: 1,
					materialUid: 40,
				},
				production: {
					lines: [
						{
							uid: 30,
							title: "Work",
							ui: "default",
							input: [],
							runtimeMs,
							outcome: {
								type: "sequence",
								outcome: [
									{
										subject: "item",
										type: "item",
										itemUid: 2,
										quantity: {
											min: 1,
											max: 1,
										},
										placement: "drop",
									},
								],
							},
						},
					],
				},
			},
			2: {
				uid: 2,
				title: "Output",
				ui: "detail",
				trigger: "open",
				artwork: {
					scale: 1,
					materialUid: 40,
				},
			},
		},
	});

export const createSessionOpenFn = (
	config = createSessionConfigFn(),
): GameWorkerProtocolSchema.Open => ({
	config: compileGameConfigFn(config),
	initial: {
		kind: "new",
	},
	preferences: {
		cheats: true,
		simpleMode: false,
	},
	simulation: {
		mode: "manual",
		speedUpMultiplier: 20,
	},
	persistence: {
		kind: "none",
	},
});

/**
 * Only finite product commands, Studio world inspection and manual saves cross this fixture.
 * Host persistence is always open so `saveFx` can capture the durable checkpoint; autosave and
 * closing flushes run only with `persist`.
 */
export const createSessionFixtureFx = Effect.fnUntraced(function* ({
	open = createSessionOpenFn(),
	persist = false,
	intervalMs = 100,
	writeSaveFx,
	isSavingEnabledFn = () => true,
}: {
	readonly open?: GameWorkerProtocolSchema.Open;
	readonly persist?: boolean;
	readonly intervalMs?: number;
	readonly writeSaveFx?: GameWorkerExecution.Props["writeSaveFx"];
	readonly isSavingEnabledFn?: () => boolean;
} = {}) {
	const writes: GameWorkerProtocolSchema.HostSave[] = [];
	let manualSave: GameWorkerProtocolSchema.HostSave | null = null;
	let manualSaving = false;
	const hostClock = yield* Clock.Clock;
	// Vitest owns the host timers and performance timeline together. Effect's
	// default Node clock captures hrtime before fake timers are installed.
	const monotonicFn = () => BigInt(Math.round(performance.now() * 1_000_000));
	const nanosFn = () => BigInt(Date.now()) * 1_000_000n;
	const clock: Clock.Clock = {
		currentTimeMillisUnsafe: () => Date.now(),
		currentTimeMillis: Effect.sync(() => Date.now()),
		currentTimeNanosUnsafe: nanosFn,
		currentTimeNanos: Effect.sync(nanosFn),
		monotonicTimeNanosUnsafe: monotonicFn,
		monotonicTimeNanos: Effect.sync(monotonicFn),
		sleep: (duration) => hostClock.sleep(duration),
	};
	const execution = yield* createTestEngineExecutionFx({
		open: {
			...open,
			persistence: {
				kind: "host",
				autosaveIntervalMs: intervalMs,
			},
		},
		isSavingEnabledFn: () => (persist || manualSaving) && isSavingEnabledFn(),
		writeSaveFx: (save) => {
			if (save.slot === "manual") manualSave = save;
			return (
				writeSaveFx?.(save) ??
				Effect.sync(() => {
					writes.push(save);
					return {
						status: "written" as const,
						slot: save.slot,
						coveredSequence: save.capturedAtSequence,
						writeId: "save:" + writes.length,
						savedAtUnixMs: Date.now(),
					};
				})
			);
		},
	}).pipe(Effect.provideService(Clock.Clock, clock));
	const commandFx = (operation: GameWorkerExecution.Operation, onCommitFn = () => true) =>
		execution.executeFx(
			operation,
			{
				manual: true,
				ephemeral: true,
			},
			onCommitFn,
		);
	const inspectFx = inspectWorldFx(execution);
	/** The durable checkpoint a manual save writes: identity cursor and random stream included, holds omitted. */
	const saveFx = Effect.suspend(() => {
		manualSave = null;
		manualSaving = true;
		return execution.saveManualFx;
	}).pipe(
		Effect.ensuring(
			Effect.sync(() => {
				manualSaving = false;
			}),
		),
		Effect.map(() => {
			if (manualSave === null) throw new Error("Manual save wrote no checkpoint.");
			return manualSave.checkpoint;
		}),
	);
	const startFx = Effect.gen(function* () {
		const { state } = yield* inspectFx;
		const owner = state.items.find((item) => item.itemUid === 1);
		if (owner === undefined) throw new Error("Missing synthetic producer.");
		return yield* commandFx({
			op: "production.start",
			payload: {
				origin: {
					kind: "tool",
				},
				ownerItemId: owner.id,
				productionUid: 30,
			},
		});
	});
	return {
		execution,
		commandFx,
		inspectFx,
		saveFx,
		startFx,
		writes,
	};
});
