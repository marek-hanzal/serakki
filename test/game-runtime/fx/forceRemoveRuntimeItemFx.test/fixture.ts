import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";

export const boardFn = (x: number) => ({
	space: 100,
	position: {
		x,
		y: 0,
	},
});
export const fixtureFn = () => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		spaces: base.spaces.map((space) => ({
			...space,
			width: 3,
			height: 1,
		})),
		items: {
			...base.items,
			[JobTestUids.forge]: {
				...base.items[JobTestUids.forge],
				production: {
					lines: [
						{
							...base.items[JobTestUids.forge].production!.lines[0],
							input: [],
						},
					],
				},
			},
		},
	});
	const itemFn = (id: number, x: number): RuntimeItemSchema.Type => ({
		id,
		item: config.items[JobTestUids.forge],
		location: boardFn(x),
		revision: id + 1000,
	});
	const owner = itemFn(201, 0);
	const survivor = itemFn(202, 1);
	const peer = itemFn(203, 2);
	const runtime: RuntimeSchema.Type = {
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: boardFn(0).space,
		spaces: [
			{
				id: boardFn(0).space,
				ownerId: 0,
				creatingDef: JobTestUids.home,
				activeDef: JobTestUids.home,
			},
		],
		items: [
			owner,
			survivor,
			peer,
		],
		jobs: [
			{
				id: 301,
				ownerItemId: owner.id,
				productionUid: JobTestUids.line,
				durationMs: 1000,
				remainingMs: 500,
			},
		],
	};
	return {
		config,
		runtime,
		owner,
		survivor,
		peer,
	};
};
