import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

const Uids = {
	count: 301,
	retire: 302,
} as const;

it.effect(
	"keeps a later Job's step-start Run while after an earlier same-step completion removes its source",
	() =>
		Effect.gen(function* () {
			const config = createJobTestConfig(100);
			config.counters = [
				{
					uid: Uids.count,
					title: "Count",
				},
			];
			const forge = config.items[U.forge]!;
			const line = forge.production!.lines[0]!;
			forge.counters = [
				{
					uid: Uids.count,
					initial: 0,
					min: 0,
					max: 10,
				},
			];
			line.input = [];
			line.outcome = {
				type: "sequence",
				outcome: [
					{
						type: "counter",
						counterUid: Uids.count,
						delta: 1,
					},
				],
			};
			// The Tool is the forge's Run while witness and retires itself through the earlier Job.
			config.items[U.tool]!.production = {
				lines: [
					{
						uid: Uids.retire,
						title: "Retire",
						ui: "default",
						runtimeMs: 100,
						input: [],
						outcome: {
							type: "sequence",
							outcome: [
								{
									type: "remove",
								},
							],
						},
					},
				],
			};
			config.spaces.find(({ uid }) => uid === U.home)!.board = [
				{
					itemUid: U.tool,
					x: 0,
					y: 0,
				},
				{
					itemUid: U.forge,
					x: 1,
					y: 0,
				},
			];
			const engine = yield* createStartedEngineFixtureFx({
				config: prepareGameConfigFn(config),
			});
			const { items } = engine.readCheckpointFn().state;
			const tool = items.find(({ itemUid }) => itemUid === U.tool);
			const owner = items.find(({ itemUid }) => itemUid === U.forge);
			if (tool === undefined || owner === undefined)
				throw new Error("The Run while fixture lost its participants.");
			engine.resultFn(engine.startLineFn(tool.id, Uids.retire));
			engine.resultFn(engine.startLineFn(owner.id, U.line));
			const [first, second] = engine.readCheckpointFn().state.jobs;
			expect(first?.ownerItemId).toBe(tool.id);
			expect(second?.id).toBeGreaterThan(first?.id ?? Number.MAX_SAFE_INTEGER);
			engine.resultFn(engine.advanceFn());
			const after = engine.readCheckpointFn().state;
			expect(after.items.map(({ id }) => id)).toEqual([
				owner.id,
			]);
			expect(after.items[0]?.counters?.[Uids.count]?.value).toBe(1);
			expect(after.jobs).toEqual([]);
		}),
);
