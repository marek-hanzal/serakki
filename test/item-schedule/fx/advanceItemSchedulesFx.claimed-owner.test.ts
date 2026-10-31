import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { useGameFx } from "~test/support/useGameFx";
import { createPulseConfigFn, spawnFx } from "./advanceItemSchedulesFx.test/fixture";

it("a claimed material source ages but cannot pulse its own replacement before delivery", () => {
	const config = createPulseConfigFn({lines:[createLine({uid: "replace-source",input: [
					{
						type: "units",
						query: {
							selector: {
								type: "item",
								itemUid: "permit",
							},
							distance: "self",
						},
						units: {
							cost: 1,
							from: "self",
						},
					},
				]})],production:{maxQueueSize:1,lines:[{uid:"replace-source",lineUid:"replace-source",runtimeMs:0,default:false,ui:"default",show:"condition:always",hide:"condition:never"}]},interval:{intervalMs: 100,lines:["replace-source"]},lifetime:{durationMs: 1000,lines:[]},units:{amount: 1,lines:[]}});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("a-consumer", "clock", 0);
			yield* spawnFx("z-source", "permit", 1);
			const runtime = yield* readRuntimeFx();
			const advanced = yield* advanceItemSchedulesFx({
				stepStart: runtime,
				runtime,
			});
			expect(advanced.runtime.jobQueue).toMatchObject([
				{
					ownerItemId: "a-consumer",
					executionUid:readLineExecutionUidFn({type:"production",uid:"pulse"}),
				},
			]);
			expect(advanced.facts).toMatchObject([
				{
					type: "job:queued",
					ownerItemId: "a-consumer",
				},
			]);
			expect(advanced.runtime.items.find((item) => item.id === "z-source")).toMatchObject({
				schedule: {
					remainingIntervalMs: 100,
					pulseSequence: 1,
					remainingDurationMs: 900,
				},
			});
			expect(runtime.jobQueue).toEqual([]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
