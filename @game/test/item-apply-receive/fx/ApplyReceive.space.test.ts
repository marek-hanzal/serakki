// long-file: 366 lines; one receiver-owned Space transport contract: destination, rollback, Inventory and source precedence share one restored World shape.
import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
	itemOutputFn,
	selfDropFn,
	sequenceFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import {
	InteractionRefs as R,
	attemptInteractionFx,
	boardItemFn,
	interactionStateFn,
} from "~test/item-apply-receive/support/attemptInteractionFx";

const L = {
	receive: 601,
	explicitSource: 611,
	sourceClock: 701,
	paidLine: 801,
	stock: {
		id: 1004,
		revision: 2004,
	},
	sourceInventory: 4,
} as const;
/** The Target receives any Source and sends it to `destination`, optionally with its own branch. */
const receiveFn = (
	destination: Parameters<typeof selfDropFn>[0] = {
		type: "space",
		spaceUid: U.room7,
	},
	receiver?: createInteractionTestConfig.Interaction["receiver"],
): createInteractionTestConfig.Interaction => ({
	uid: L.receive,
	on: "receive",
	selector: {
		type: "any",
	},
	dragged: selfDropFn(destination),
	...(receiver === undefined
		? {}
		: {
				receiver,
			}),
});
/** The receiver's own Outcome followed by one generated Output. */
const receiverFn = <const First extends object>(first: First) => sequenceFn(first, itemOutputFn());
const configFn = (
	rule = receiveFn(),
	board = {
		width: 4,
		height: 2,
	},
) =>
	createInteractionTestConfig({
		board,
		items: [
			{
				uid: U.target,
				interactions: [
					rule,
				],
			},
		],
	});
/** Home (1) holds Source at 0 and Target at 3; room-7 (2) and room-9 (3) are live global Spaces. */
const stateFn = () => {
	const state = interactionStateFn([
		boardItemFn(R.source, U.source, 0),
		boardItemFn(R.target, U.target, 3),
	]);
	state.spaces.push(
		{
			id: 2,
			ownerId: 0,
			creatingDef: U.room7,
			activeDef: U.room7,
		},
		{
			id: 3,
			ownerId: 0,
			creatingDef: U.room9,
			activeDef: U.room9,
		},
	);
	return state;
};
const blockedFn = (result: Effect.Success<ReturnType<typeof attemptInteractionFx>>) => {
	expect(result.attempt).toMatchObject({
		kind: "reject",
		reason: "blocked",
	});
	expect(result.after).toEqual(result.before);
};

describe("receiver-owned Space interaction", () => {
	it.effect(
		"rejects Previous Space without history before target effects or outcomes and never swaps",
		() =>
			Effect.gen(function* () {
				blockedFn(
					yield* attemptInteractionFx(
						configFn(
							receiveFn(
								"previous",
								receiverFn({
									type: "replace",
									itemUid: U.result,
								}),
							),
						),
						stateFn(),
					),
				);
			}),
	);

	it.effect.each([
		{
			type: "space",
			spaceUid: U.room7,
		},
		"previous",
	] as const)("transports to %s with its lifetime, without player navigation", (space) =>
		Effect.gen(function* () {
			const config = configFn(receiveFn(space), {
				width: 8,
				height: 4,
			});
			config.items[U.source].interval = [
				{
					uid: L.sourceClock,
					intervalMs: 100000,
					type: "sequence",
					outcome: [],
				},
			];
			const state = stateFn();
			state.previousSpace = 2;
			state.items[0]!.schedule = {
				[L.sourceClock]: {
					remainingMs: 12_345,
				},
			};
			const result = yield* attemptInteractionFx(config, state);
			expect(result.attempt.kind).toBe("interaction");
			const source = result.after.items.find((item) => item.id === R.source.id);
			expect(source).toMatchObject({
				itemUid: U.source,
				schedule: {
					[L.sourceClock]: {
						remainingMs: 12_345,
					},
				},
				location: {
					space: 2,
					position: {
						x: 4,
						y: 2,
					},
				},
			});
			expect(source?.revision).not.toEqual(result.before.items[0].revision);
			expect(result.after.currentSpace).toBe(1);
			expect(result.after.previousSpace).toBe(2);
			expect(
				result.after.items.find((item) => item.id === R.target.id)?.revision,
			).toBeGreaterThan(10000);
		}),
	);

	it.effect.each([
		"replace",
		"remove",
	] as const)(
		"%s the receiver and emits its outcome from the receiver cell while transporting the source",
		(receiver) =>
			Effect.gen(function* () {
				const result = yield* attemptInteractionFx(
					configFn(
						receiveFn(
							undefined,
							receiverFn(
								receiver === "replace"
									? {
											type: "replace",
											itemUid: U.result,
										}
									: {
											type: "remove",
										},
							),
						),
					),
					stateFn(),
				);
				expect(result.attempt.kind).toBe("interaction");
				const cell = {
					space: 1,
					position: {
						x: 3,
						y: 0,
					},
				};
				const output = result.after.items.find((item) => item.itemUid === U.output);
				if (receiver === "replace") {
					expect(
						result.after.items.find((item) => item.itemUid === U.result)?.location,
					).toEqual(cell);
					expect(output?.location.space).toBe(1);
					expect(
						Math.abs((output?.location.position.x ?? 0) - 3) +
							Math.abs(output?.location.position.y ?? 0),
					).toBe(1);
				} else {
					expect(result.after.items.some((item) => item.id === R.target.id)).toBe(false);
					expect(output?.location).toEqual(cell);
				}
				expect(
					result.after.items.find((item) => item.id === R.source.id)?.location.space,
				).toBe(2);
			}),
	);

	it.effect("preserves Inventory contents and paid production when its owner travels", () =>
		Effect.gen(function* () {
			const config = configFn();
			config.items[U.source].production = {
				lines: [
					{
						uid: L.paidLine,
						title: "line",
						description: "line",
						input: [
							{
								type: "materials",
								query: {
									distance: "close",
									selector: {
										type: "item",
										itemUid: U.blocker,
									},
								},
								quantity: 1,
							},
						],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 1_000,
						ui: "default",
					},
				],
			};
			const state = stateFn();
			state.spaces.push({
				id: L.sourceInventory,
				ownerId: R.source.id,
				creatingDef: U.home,
				activeDef: U.home,
			});
			state.items.push(boardItemFn(L.stock, U.blocker, 0, L.sourceInventory));
			state.jobs.push({
				id: 3001,
				durationMs: 1000,
				remainingMs: 1000,
				ownerItemId: R.source.id,
				productionUid: L.paidLine,
			});
			const result = yield* attemptInteractionFx(config, state);
			expect(result.attempt.kind).toBe("interaction");
			expect(result.after.items.find((item) => item.id === L.stock.id)).toEqual(
				result.before.items.find((item) => item.id === L.stock.id),
			);
			expect(result.after.spaces).toEqual(result.before.spaces);
			expect(result.after.jobs).toEqual(result.before.jobs);
			expect(result.after.items.find((item) => item.id === R.source.id)?.location.space).toBe(
				2,
			);
		}),
	);

	it.effect(
		"rolls back transport, target replacement and outcomes when the destination is full",
		() =>
			Effect.gen(function* () {
				const state = {
					...stateFn(),
					previousSpace: 2,
				};
				// Eight blockers fill the 4x2 previous Space.
				for (let index = 0; index < 8; index++)
					state.items.push(
						boardItemFn(
							{
								id: 1101 + index,
								revision: 2101 + index,
							},
							U.blocker,
							index % 4,
							2,
							Math.floor(index / 4),
						),
					);
				blockedFn(
					yield* attemptInteractionFx(
						configFn(
							receiveFn(
								"previous",
								receiverFn({
									type: "replace",
									itemUid: U.result,
								}),
							),
						),
						state,
					),
				);
			}),
	);

	it.effect.each([
		"accepts",
		"rejects",
	] as const)(
		"lets an explicit source interaction that %s replace the receiver transport",
		(outcome) =>
			Effect.gen(function* () {
				const config = configFn();
				config.items[U.source].interactions = [
					{
						uid: L.explicitSource,
						on: "apply",
						selector: {
							type: "item",
							itemUid: U.target,
						},
						// Rejection cannot fall back to the receiver transport or a swap.
						dragged:
							outcome === "accepts"
								? sequenceFn({
										type: "remove",
									})
								: sequenceFn(
										itemOutputFn({
											quantity: 100,
										}),
										{
											type: "item",
											subject: "self",
											placement: "drop",
										},
									),
					},
				];
				const result = yield* attemptInteractionFx(config, stateFn());
				if (outcome === "rejects") return blockedFn(result);
				expect(result.attempt.kind).toBe("interaction");
				expect(result.after.items.some((item) => item.id === R.source.id)).toBe(false);
			}),
	);
});
