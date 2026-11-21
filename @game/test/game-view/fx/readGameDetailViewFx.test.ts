// long-file: 410 lines; one native Detail projection owner; its fixture already lives in readGameDetailViewFx.test/.
import { Cause, Effect, Exit, Option } from "effect";
import { expect, it } from "vitest";
import { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import {
	D,
	createDetailConfigFn,
	createDetailCheckpointFn,
	createDetailExecutionFx,
	readDetailFx,
} from "./readGameDetailViewFx.test/cppFixture";

it("projects fixed duration and accepted Stop independently of new input readiness", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createDetailExecutionFx();
				expect((yield* fixture.inspectFx).state.entrySeen).toBe(false);
				const detail = yield* readDetailFx(fixture.execution);
				expect(detail.lines[0]).toMatchObject({
					runtimeMs: 2000,
					materialVisualAvailable: false,
					playReady: false,
					controls: {
						canCancel: true,
					},
					work: {
						jobId: 9,
						durationMs: 2000,
						remainingMs: 1200,
					},
					inputs: [
						{
							paid: true,
							ready: true,
						},
					],
				});
				expect(detail.lines[0]?.inputs[0]?.availableQuantity).toBeUndefined();
				expect(GameViewSchema.shape.detail.parse(structuredClone(detail))).toEqual(detail);
				const config = createDetailConfigFn();
				const producer = config.items[1];
				if (producer?.production === undefined) throw new Error("Missing producer.");
				producer.production.lines = producer.production.lines.map((line) => ({
					...line,
					available: D.night,
					runWhile: D.day,
				}));
				const closed = yield* createDetailExecutionFx(config);
				expect(
					(yield* readDetailFx(closed.execution)).lines.find(
						(line) => line.productionUid === D.first,
					),
				).toMatchObject({
					enabled: true,
					playReady: false,
					controls: {
						canCancel: true,
					},
					work: {
						status: "running",
					},
				});
				expect(
					(yield* readDetailFx(closed.execution)).lines.find(
						(line) => line.productionUid === D.first,
					)?.blockingHint,
				).toBeUndefined();
				const ready = createDetailCheckpointFn();
				ready.state.jobs[0]!.remainingMs = 0;
				const waiting = yield* createDetailExecutionFx(config, ready);
				expect(
					(yield* readDetailFx(waiting.execution)).lines.find(
						(line) => line.productionUid === D.first,
					)?.work.status,
				).toBe("awaiting-outcome");
				const paused = structuredClone(ready);
				paused.state.timeOfDayMs = 0;
				const blocked = yield* createDetailExecutionFx(config, paused);
				expect(
					(yield* readDetailFx(blocked.execution)).lines.find(
						(line) => line.productionUid === D.first,
					),
				).toMatchObject({
					enabled: false,
					controls: {
						canCancel: false,
					},
					work: {
						status: "paused",
						jobId: 9,
						remainingMs: 0,
					},
				});
				const idle = createDetailCheckpointFn();
				idle.state.jobs = [];
				const fresh = yield* createDetailExecutionFx(config, idle);
				expect(
					(yield* readDetailFx(fresh.execution)).lines.every((line) => !line.enabled),
				).toBe(true);
				const hiddenConfig = createDetailConfigFn();
				const action = hiddenConfig.items[1];
				if (action?.production === undefined) throw new Error("Missing action.");
				action.ui = "action";
				action.production.lines = action.production.lines.filter(
					(line) => line.uid === D.hidden,
				);
				const hiddenCheckpoint = createDetailCheckpointFn();
				hiddenCheckpoint.state.jobs[0]!.productionUid = D.hidden;
				const hidden = yield* createDetailExecutionFx(hiddenConfig, hiddenCheckpoint);
				const hiddenDetail = yield* readDetailFx(hidden.execution);
				expect(hiddenDetail.lines).toEqual([]);
				expect(hiddenDetail.actionLine?.inputs[0]?.availableQuantity).toBeUndefined();
				expect(hiddenDetail.actionLine?.inputs).toMatchObject([
					{
						paid: true,
						ready: true,
					},
				]);
				expect(hiddenDetail.actionLine?.work.status).toBe("idle");
				expect(hiddenDetail.actionLine?.controls.canCancel).toBe(false);
				expect(hiddenDetail.activeJob?.jobId).toBe(9);
				expect(hiddenDetail.canMake).toBe(false);
			}),
		),
	);
});

it("publishes the deciding rule's authored hint in both views of a blocked Action line", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = createDetailConfigFn();
				const owner = config.items[1];
				const condition = owner?.conditions.find(({ uid }) => uid === D.day);
				const line = owner?.production?.lines.find(({ uid }) => uid === D.first);
				if (!owner?.production || condition?.root.type !== "group" || !line)
					throw new Error("Missing synthetic Action or Condition.");
				owner.ui = "action";
				owner.production.lines = [
					line,
				];
				line.runWhile = condition.uid;
				condition.root.children.push({
					type: "time",
					min: 66_000_000,
					max: 18_000_000,
					not: false,
					hint: "Wait for nightfall.",
				});
				const fixture = yield* createDetailExecutionFx(config);
				const detail = yield* readDetailFx(fixture.execution);
				const expected = {
					conditionUid: D.day,
					hint: "Wait for nightfall.",
				};
				expect(detail.actionLine?.blockingHint).toStrictEqual(expected);
				expect(detail.lines[0]?.blockingHint).toStrictEqual(expected);
				expect(GameViewSchema.shape.detail.parse(detail)).toStrictEqual(detail);
			}),
		),
	);
});

it("keeps the same watch and identity through real committed Counter changes", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = createDetailConfigFn(),
					checkpoint = createDetailCheckpointFn();
				checkpoint.state.jobs = [];
				const line = config.items[1]?.production?.lines.find(
					(line) => line.uid === D.first,
				);
				if (line === undefined) throw new Error("Missing line.");
				line.input = [];
				line.runtimeMs = 0;
				line.outcome = {
					type: "sequence",
					outcome: [
						{
							type: "counter",
							counterUid: D.energy,
							delta: -1,
						},
					],
				};
				const fixture = yield* createDetailExecutionFx(config, checkpoint);
				yield* fixture.commandFx({
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: 3,
						productionUid: D.first,
					},
				});
				yield* fixture.commandFx({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				const detail = yield* readDetailFx(fixture.execution);
				expect(detail.watchId).toBe(7);
				expect(detail.target).toMatchObject({
					kind: "live",
					itemId: 3,
					itemUid: 1,
				});
				expect(detail.counters).toEqual([
					{
						uid: D.energy,
						value: 2,
						min: 0,
						max: 10,
					},
				]);
			}),
		),
	);
});

it("projects independently owned recipes and paid material from one native snapshot", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createDetailExecutionFx();
				const before = yield* fixture.inspectFx;
				const detail = yield* readDetailFx(fixture.execution);
				expect(
					detail.lines.map(({ productionUid, runtimeMs }) => [
						productionUid,
						runtimeMs,
					]),
				).toEqual([
					[
						D.first,
						2000,
					],
					[
						D.second,
						3000,
					],
				]);
				expect(detail.actionLine).toBeNull();
				expect(detail.lines[0]?.work).toMatchObject({
					jobId: 9,
					remainingMs: 1200,
					durationMs: 2000,
				});
				expect(detail.lines[0]?.inputs).toMatchObject([
					{
						inputIndex: 0,
						paid: true,
						ready: true,
					},
				]);
				expect(detail.counters).toEqual([
					{
						uid: D.energy,
						value: 3,
						min: 0,
						max: 10,
					},
				]);
				expect(GameViewSchema.shape.detail.parse(structuredClone(detail))).toEqual(detail);
				expect(yield* fixture.inspectFx).toEqual(before);
			}),
		),
	);
});

it("keeps hidden Production gate admission in availability then Run while order", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				for (const available of [
					D.missingAvailable,
					undefined,
				]) {
					const config = createDetailConfigFn(),
						owner = config.items[1];
					if (owner?.production === undefined) throw new Error("Missing producer.");
					owner.production.lines = owner.production.lines
						.filter((line) => line.uid === D.hidden)
						.map((line) => ({
							...line,
							available,
							runWhile: D.missingRun,
						}));
					const checkpoint = createDetailCheckpointFn();
					checkpoint.state.jobs = [];
					const fixture = yield* createDetailExecutionFx(config, checkpoint);
					const exit = yield* Effect.exit(readDetailFx(fixture.execution));
					expect(Exit.isFailure(exit)).toBe(true);
					if (Exit.isFailure(exit)) {
						const failure = Cause.findErrorOption(exit.cause);
						expect(Option.isSome(failure)).toBe(true);
						if (Option.isSome(failure))
							expect(failure.value).toMatchObject({
								cause: {
									cause: {
										conditionUid: available ?? D.missingRun,
										reason: "missing-condition",
									},
								},
							});
					}
				}
			}),
		),
	);
});

it("follows replacements between publications and retains the exact terminal subject without live controls", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = createDetailConfigFn(),
					checkpoint = createDetailCheckpointFn();
				checkpoint.state.jobs = [];
				checkpoint.state.items[0]!.counters![D.energy]!.value = 1;
				const line = config.items[1]?.production?.lines.find(
					(line) => line.uid === D.first,
				);
				if (line === undefined) throw new Error("Missing line.");
				line.input = [];
				line.runtimeMs = 0;
				line.outcome = {
					type: "sequence",
					outcome: [
						{
							type: "replace",
							itemUid: 1,
						},
						{
							type: "counter-transfer",
							counterUid: D.energy,
						},
					],
				};
				const fixture = yield* createDetailExecutionFx(config, checkpoint);
				yield* readDetailFx(fixture.execution);
				yield* fixture.commandFx({
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: 3,
						productionUid: D.first,
					},
				});
				yield* fixture.commandFx({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				const live = yield* fixture.inspectFx,
					replacement = live.state.items[0];
				if (replacement === undefined) throw new Error("Missing replacement.");
				expect(replacement.id).not.toBe(3);
				expect((yield* readDetailFx(fixture.execution)).target).toMatchObject({
					kind: "live",
					itemId: replacement.id,
				});
				yield* fixture.commandFx({
					op: "cheat.removeItem",
					payload: {
						origin: {
							kind: "tool",
						},
						item: {
							itemId: replacement.id,
							revision: replacement.revision,
						},
					},
				});
				const detail = yield* readDetailFx(fixture.execution),
					removed = yield* fixture.inspectFx;
				expect(detail.watchId).toBe(7);
				expect(detail.target).toEqual({
					kind: "removed",
					itemId: replacement.id,
					itemUid: 1,
					removedAtSequence: removed.sequence,
				});
				expect(detail.counters).toEqual([
					{
						uid: D.energy,
						value: 1,
						min: 0,
						max: 10,
					},
				]);
				expect(detail.canMake).toBe(false);
				expect(
					detail.lines.every(
						(line) => !line.enabled && !line.controls.canCancel && !line.playReady,
					),
				).toBe(true);
				fixture.execution.resetProjectionFn();
				expect((yield* readDetailFx(fixture.execution)).target).toEqual(detail.target);
			}),
		),
	);
});
