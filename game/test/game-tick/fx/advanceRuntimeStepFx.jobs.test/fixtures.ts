import {
	InputTestUids as U,
	inputRuntimeTestConfig,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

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
