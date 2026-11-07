import { Effect } from "effect";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useGameFx } from "~test/support/useGameFx";
import { configFn, prepareFx, attemptFx, productionUid } from "./OrderOutcome.test/fixture";

it("bounds recursive zero-time Orders while retaining already-paid blocked work", () => {
	const config = configFn();
	const line = config.items.forge.production!.lines.find(({ uid }) => uid === productionUid)!;
	line.runtimeMs = 0;
	line.input = [];
	line.outcome = {
		type: "sequence",
		outcome: [
			{
				type: "order",
				target: {
					type: "self",
				},
				productionUid,
			},
		],
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareFx();
			const before = yield* readRuntimeFx();
			let identities = 0;
			const applied = yield* attemptFx(config, before).pipe(
				Effect.provideService(
					RuntimeIdentityFx,
					Effect.sync(() => `instant:${++identities}`),
				),
			);
			return {
				applied,
				identities,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.applied.type).toBe("success");
	expect(result.identities).toBeGreaterThan(1);
	expect(result.identities).toBeLessThanOrEqual(128);
	expect(result.applied.runtime.jobs).toEqual([
		expect.objectContaining({
			ownerItemId: "near",
			productionUid,
			remainingMs: 0,
		}),
	]);
});

it("lets a ticket Interval order one factory, spend its own unit and retire without charging timed work again", () => {
	const config = configFn();
	config.items.water.reactions = undefined;
	config.items.tool.counters = [
		{
			uid: "units",
			title: "Units",
			initial: 1,
			min: 0,
		},
	];
	config.items.tool.conditions = [
		{
			uid: "empty",
			title: "Empty ticket",
			root: {
				type: "counter",
				counterUid: "units",
				min: 0,
				max: 0,
				minInclusive: true,
				maxInclusive: true,
				not: false,
			},
		},
	];
	config.items.tool.conditions.push({
		uid: "funded",
		title: "Ticket has units",
		root: {
			type: "counter",
			counterUid: "units",
			min: 1,
			minInclusive: true,
			maxInclusive: true,
			not: false,
		},
	});
	config.items.tool.reactions = [
		{
			uid: "retire",
			title: "Retire empty ticket",
			conditionUid: "empty",
			type: "sequence",
			outcome: [
				{
					type: "remove",
				},
			],
		},
	];
	config.items.tool.interval = [
		{
			uid: "orders",
			intervalMs: 100,
			available: "funded",
			type: "sequence",
			outcome: [
				{
					type: "order",
					target: {
						type: "query",
						itemUid: "forge",
						distance: "any",
					},
					productionUid,
				},
				{
					type: "counter",
					counterUid: "units",
					delta: -1,
				},
			],
		},
	];
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareFx();
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const started = yield* readRuntimeFx();
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return {
				started,
				next: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.started.items.some(({ id }) => id === "ticket")).toBe(false);
	expect(result.started.jobs).toEqual([
		expect.objectContaining({
			productionUid,
			durationMs: 500,
			remainingMs: 500,
		}),
	]);
	expect(result.next.jobs).toEqual([
		expect.objectContaining({
			id: result.started.jobs[0]?.id,
			remainingMs: 400,
		}),
	]);
});
