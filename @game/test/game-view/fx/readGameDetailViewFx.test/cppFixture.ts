import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { Effect } from "effect";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import {
	createSessionConfigFn,
	createSessionOpenFn,
	createSessionFixtureFx,
} from "~test/engine-worker/support/createSessionFixtureFx";

export const D = {
	hidden: 201,
	first: 202,
	second: 203,
	energy: 204,
	phase: 205,
	missingAvailable: 206,
	missingRun: 207,
	day: 210,
	night: 212,
} as const;

export const createDetailConfigFn = () => {
	const config = createSessionConfigFn();
	config.counters = [
		{
			uid: D.energy,
			title: "Energy",
		},
	];
	const producer = config.items[1];
	if (producer === undefined || producer.production === undefined)
		throw new Error("Missing producer.");
	producer.counters = [
		{
			uid: D.energy,
			initial: 3,
			min: 0,
			max: 10,
		},
	];
	producer.interval = [
		{
			uid: D.phase,
			intervalMs: 8000,
			type: "sequence",
			outcome: [],
		},
	];
	producer.conditions = ConditionSchema.array().parse([
		{
			uid: D.day,
			title: "Day",
			root: {
				type: "group",
				uid: 211,
				title: "Day",
				operator: "and",
				not: false,
				children: [
					{
						type: "time",
						min: 18_000_000,
						max: 66_000_000,
					},
				],
			},
		},
		{
			uid: D.night,
			title: "Night",
			root: {
				type: "group",
				uid: 213,
				title: "Night",
				operator: "and",
				not: false,
				children: [
					{
						type: "time",
						min: 66_000_000,
						max: 18_000_000,
					},
				],
			},
		},
	]);
	const base = producer.production.lines[0];
	if (base === undefined) throw new Error("Missing recipe.");
	producer.production.lines = [
		{
			...base,
			uid: D.hidden,
			runtimeMs: 1000,
			ui: "simple" as const,
			visible: D.night,
		},
		{
			...base,
			uid: D.first,
			runtimeMs: 2000,
			ui: "default" as const,
		},
		{
			...base,
			uid: D.second,
			runtimeMs: 3000,
			ui: "simple" as const,
		},
	].map((line) => ({
		...line,
		input: [
			{
				type: "materials",
				quantity: 1,
				query: {
					distance: "far",
					selector: {
						type: "item",
						itemUid: 2,
					},
				},
			},
		],
		outcome: {
			type: "sequence",
			outcome: [],
		},
	}));
	return config;
};
export const createDetailCheckpointFn = () =>
	CheckpointSchema.parse({
		sequence: 3,
		identityCursor: 9,
		random: [
			1,
			2,
			3,
			4,
		],
		state: {
			timeOfDayMs: 43_200_000,
			currentSpace: 1,
			cheats: {
				everEnabled: true,
				speedUpGameplay: false,
			},
			spaces: [
				{
					id: 1,
					ownerId: 0,
					creatingDef: 10,
					activeDef: 10,
				},
			],
			items: [
				{
					id: 3,
					revision: 4,
					itemUid: 1,
					location: {
						space: 1,
						position: {
							x: 0,
							y: 0,
						},
					},
					counters: {
						[D.energy]: {
							value: 3,
							min: 0,
							max: 10,
						},
					},
					schedule: {
						[D.phase]: {
							remainingMs: 900,
						},
					},
				},
			],
			jobs: [
				{
					id: 9,
					ownerItemId: 3,
					productionUid: D.first,
					durationMs: 2000,
					remainingMs: 1200,
				},
			],
		},
	});
export const createDetailExecutionFx = (
	config: GameConfigSchema.Type = createDetailConfigFn(),
	checkpoint: CheckpointSchema.Type = createDetailCheckpointFn(),
) =>
	Effect.gen(function* () {
		const fixture = yield* createSessionFixtureFx({
			open: {
				...createSessionOpenFn(config),
				initial: {
					kind: "restore",
					checkpoint,
				},
			},
		});
		fixture.execution.setSelectionFn({
			viewRevision: 1,
			boardObservationRevision: null,
			detail: {
				watchId: 7,
				target: {
					kind: "instance",
					itemId: 3,
				},
			},
		});
		return fixture;
	});
export const readDetailFx = (execution: GameWorkerExecution) =>
	execution.readProjectionFx(null).pipe(
		Effect.map((projection) => {
			const detail = projection?.view.detail;
			if (detail === undefined || detail === null)
				throw new Error("Missing selected native Detail.");
			return detail;
		}),
	);
