import { ClockTestUids as U } from "~test/item-schedule/fx/clockSchedule.test/fixture";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import * as Outcome from "~/outcome/fx/attemptOutcomePlanFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnFx } from "./advanceItemSchedulesFx.test/fixture";
import { createClockConfig } from "./clockSchedule.test/fixture";

it("keeps a general pulse's snapshot intact across ordered Self Counter writes", () => {
	const base = createClockConfig(
		{
			production: undefined,
			ui: "detail",
			trigger: "open",
			counters: [
				{
					uid: U.hits,
					initial: 0,
					min: 0,
					max: 3,
				},
			],
			interval: [
				{
					uid: U.first,
					intervalMs: 100,
					type: "sequence",
					outcome: [
						{
							type: "counter",
							counterUid: U.hits,
							delta: 1,
						},
					],
				},
				{
					uid: U.read,
					intervalMs: 100,
					type: "sequence",
					outcome: [
						{
							type: "time",
							time: 900,
							available: U.ready,
						},
					],
				},
				{
					uid: U.last,
					intervalMs: 100,
					type: "sequence",
					available: U.ready,
					outcome: [
						{
							type: "counter",
							counterUid: U.hits,
							delta: 3,
						},
						{
							type: "counter",
							counterUid: U.hits,
							delta: -1,
						},
					],
				},
			],
		},
		[
			{
				uid: U.hits,
				title: "Hits",
			},
		],
	);
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[U.clock]: {
				...base.items[U.clock],
				conditions: [
					{
						uid: U.ready,
						title: "Ready",
						root: {
							type: "counter",
							counterUid: U.hits,
							min: 1,
							minInclusive: true,
						},
					},
				],
			},
		},
	});
	let pinned: RuntimeSchema.Type | undefined;
	const attemptFx = Outcome.attemptOutcomePlanFx;
	const spy = vi.spyOn(Outcome, "attemptOutcomePlanFx").mockImplementation((props) => {
		if (props.outcome === props.subject.item.interval?.[1]) {
			pinned = props.runtime;
			Object.freeze(pinned.items);
		}
		return attemptFx(props);
	});
	try {
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnFx(U.clock, 0);
				const initial = yield* readRuntimeFx();
				Object.freeze(initial.items);
				const result = yield* advanceItemSchedulesFx({
					stepStart: initial,
					runtime: initial,
				});
				expect(result.runtime.time).toBe(900);
				expect(result.runtime.items[0].counters?.[U.hits].value).toBe(2);
				expect(initial.items[0].counters?.[U.hits].value).toBe(0);
				expect(pinned?.items[0].counters?.[U.hits].value).toBe(1);
				expect(result.facts).toMatchObject([
					{
						effects: [
							{
								facts: [
									{
										previous: {
											value: 0,
										},
										state: {
											value: 1,
										},
									},
								],
							},
						],
					},
					{
						effects: [
							{
								facts: [
									{
										previous: {
											value: 1,
										},
										state: {
											value: 3,
										},
									},
								],
							},
							{
								facts: [
									{
										previous: {
											value: 3,
										},
										state: {
											value: 2,
										},
									},
								],
							},
						],
					},
				]);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	} finally {
		spy.mockRestore();
	}
});
