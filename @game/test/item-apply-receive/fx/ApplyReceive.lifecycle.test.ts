// long-file: 338 lines; one busy-participant lifecycle contract for Apply/Receive source, target and Replace construction.
import type { z } from "zod";
import { Effect } from "effect";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { expect, it } from "@effect/vitest";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
	sequenceFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import {
	InteractionRefs as R,
	attemptInteractionFx,
	boardItemFn,
	interactionStateFn,
} from "~test/item-apply-receive/support/attemptInteractionFx";

const L = {
	interaction: 601,
	charge: 701,
	coincidental: 703,
	sourceLine: 801,
	targetLine: 802,
	sourceJob: 3001,
	targetJob: 3002,
	stock: {
		id: 1005,
		revision: 2005,
	},
} as const;
/** One paid Line consuming the Output role as its material. */
const productionFn = (
	uid: number,
	outcome: z.infer<typeof OutcomePlanSchema> = {
		type: "sequence",
		outcome: [],
	},
) => ({
	lines: [
		{
			uid,
			title: "Line",
			input: [
				{
					type: "materials" as const,
					query: {
						distance: "far" as const,
						selector: {
							type: "item" as const,
							itemUid: U.output,
						},
					},
					quantity: 1,
				},
			],
			outcome,
			runtimeMs: 1000,
			ui: "default" as const,
		},
	],
});
const jobFn = (id: number, ownerItemId: number, productionUid: number) => ({
	id,
	ownerItemId,
	productionUid,
	durationMs: 1000,
	remainingMs: 1000,
});
const counterFn = (uid: number, initial: number) => ({
	uid,
	initial,
	min: 0,
	max: 10,
});

it.effect.each([
	"consume",
	"use",
] as const)(
	"allows a busy Apply source to change Counters and %s it without settling paid work",
	(action) =>
		Effect.gen(function* () {
			const config = createInteractionTestConfig({
				board: {
					width: 6,
					height: 2,
				},
				counters: [
					{
						uid: L.charge,
						title: "Charge",
					},
				],
				rule: {
					uid: L.interaction,
					on: "apply",
					selector: {
						type: "item",
						itemUid: U.target,
					},
					dragged: sequenceFn(
						{
							type: "counter",
							counterUid: L.charge,
							delta: -1,
						},
						action === "consume"
							? {
									type: "remove",
								}
							: {
									type: "item",
									subject: "self",
									placement: "drop",
								},
					),
				},
				items: [
					{
						uid: U.source,
						counters: [
							counterFn(L.charge, 5),
						],
						production: productionFn(
							L.sourceLine,
							sequenceFn({
								type: "item",
								subject: "item",
								itemUid: U.result,
								placement: "drop",
								quantity: {
									min: 1,
									max: 1,
								},
							}),
						),
					},
				],
			});
			const state = interactionStateFn([
				{
					...boardItemFn(R.source, U.source, 0),
					counters: {
						[L.charge]: {
							min: 0,
							max: 10,
							value: 5,
						},
					},
				},
				boardItemFn(R.target, U.target, 3),
			]);
			state.jobs = [
				jobFn(L.sourceJob, R.source.id, L.sourceLine),
			];
			const result = yield* attemptInteractionFx(config, state);
			expect(result.attempt.kind).toBe("interaction");
			const source = result.after.items.find(({ id }) => id === R.source.id);
			if (action === "use") {
				expect(source?.counters?.[L.charge]?.value).toBe(4);
				expect(source?.location).not.toEqual(result.before.items[0].location);
				expect(result.after.jobs).toEqual(result.before.jobs);
			} else {
				expect(source).toBeUndefined();
				expect(result.after.jobs).toEqual([]);
				expect(result.events).toContainEqual(
					expect.objectContaining({
						type: "job:aborted",
						jobId: L.sourceJob,
						reason: "owner-removed",
					}),
				);
				expect(result.events).toContainEqual(
					expect.objectContaining({
						type: "item:removed",
						snapshot: expect.objectContaining({
							counters: {
								[L.charge]: {
									min: 0,
									max: 10,
									value: 4,
								},
							},
						}),
					}),
				);
			}
			expect(
				result.events.some(
					(event) => Reflect.get(Object(event), "type") === "job:completed",
				),
			).toBe(false);
			expect(
				result.after.items.some(
					({ itemUid }) => itemUid === U.output || itemUid === U.result,
				),
			).toBe(false);
		}),
);

it.effect.each([
	"keep",
	"remove",
	"replace",
] as const)("lets a busy target interaction %s it through ordinary cleanup", (effect) =>
	Effect.gen(function* () {
		const config = createInteractionTestConfig({
			board: {
				width: 6,
				height: 2,
			},
			rule: {
				uid: L.interaction,
				on: "apply",
				selector: {
					type: "item",
					itemUid: U.target,
				},
				dragged: sequenceFn({
					type: "remove",
				}),
				...(effect === "keep"
					? {}
					: {
							receiver:
								effect === "replace"
									? sequenceFn({
											type: "replace",
											itemUid: U.result,
										})
									: sequenceFn({
											type: "remove",
										}),
						}),
			},
			items: [
				{
					uid: U.target,
					production: productionFn(L.targetLine),
				},
			],
		});
		const state = interactionStateFn([
			boardItemFn(R.source, U.source, 0),
			boardItemFn(R.target, U.target, 1),
			boardItemFn(L.stock, U.output, 2),
		]);
		state.jobs = [
			jobFn(L.targetJob, R.target.id, L.targetLine),
		];
		const result = yield* attemptInteractionFx(config, state);
		expect(result.attempt.kind).toBe("interaction");
		if (effect === "keep") {
			expect(result.after.jobs).toEqual(result.before.jobs);
			expect(result.after.items.find(({ id }) => id === R.target.id)?.itemUid).toBe(U.target);
		} else {
			expect(result.after.jobs).toEqual([]);
			expect(result.after.items.some(({ id }) => id === R.target.id)).toBe(false);
		}
		expect(result.after.items.find(({ id }) => id === L.stock.id)).toEqual(
			result.before.items.find(({ id }) => id === L.stock.id),
		);
	}),
);

it.effect("initializes a Replace result's same-UID Counter from its own definition", () =>
	Effect.gen(function* () {
		const config = createInteractionTestConfig({
			counters: [
				{
					uid: L.coincidental,
					title: "Shared charge",
				},
			],
			rule: {
				uid: L.interaction,
				on: "apply",
				selector: {
					type: "item",
					itemUid: U.target,
				},
				// The pre-Replace write to the target never carries into the new identity.
				receiver: sequenceFn(
					{
						type: "counter",
						counterUid: L.coincidental,
						delta: 5,
					},
					{
						type: "replace",
						itemUid: U.result,
					},
				),
			},
			items: [
				{
					uid: U.target,
					counters: [
						counterFn(L.coincidental, 1),
					],
				},
				{
					uid: U.result,
					counters: [
						counterFn(L.coincidental, 3),
					],
				},
			],
		});
		const result = yield* attemptInteractionFx(
			config,
			interactionStateFn([
				boardItemFn(R.source, U.source, 0),
				{
					...boardItemFn(R.target, U.target, 1),
					counters: {
						[L.coincidental]: {
							min: 0,
							max: 10,
							value: 1,
						},
					},
				},
			]),
		);
		expect(result.attempt.kind).toBe("interaction");
		const replaced = result.after.items.find((item) => item.itemUid === U.result);
		expect(result.after.items.some(({ id }) => id === R.target.id)).toBe(false);
		expect(replaced?.location).toEqual(result.before.items[1].location);
		expect(replaced?.counters).toEqual({
			[L.coincidental]: {
				min: 0,
				max: 10,
				value: 3,
			},
		});
	}),
);
