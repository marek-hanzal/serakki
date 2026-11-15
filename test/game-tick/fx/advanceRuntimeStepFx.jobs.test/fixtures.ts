import { Effect } from "effect";
import {
	InputTestUids as U,
	inputRuntimeTestConfig,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

export { InputTestUids as JobsTestUids } from "~test/production-input/support/inputRuntimeTestConfig";
const workshop = inputRuntimeTestConfig.items[U.workshop]!;
export const config = GameConfigSchema.parse({
	...inputRuntimeTestConfig,
	counters: [],
	spaces: inputRuntimeTestConfig.spaces.map((space) => ({
		...space,
		width: 15,
		height: 10,
	})),
	meta: {
		...inputRuntimeTestConfig.meta,
		defaultSpaceSize: {
			width: 15,
			height: 10,
		},
	},
	items: {
		[U.workshop]: {
			...workshop,
			production: {
				lines: [
					{
						...workshop.production!.lines[0]!,
						input: [],
						uid: workshop.production!.lines[0]!.uid,
						runtimeMs: 500000,
						ui: "default",
					},
				],
			},
		},
	},
	groups: [],
});

export const prepareJobsFx = (count: number) =>
	Effect.gen(function* () {
		for (let index = 0; index < count; index++) {
			const owner = yield* spawnItemFx({
				itemUid: U.workshop,
				spaceUid: U.home,
				position: {
					x: index % 15,
					y: Math.floor(index / 15),
				},
			});
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: U.build,
			});
		}
		return yield* readRuntimeFx();
	});
