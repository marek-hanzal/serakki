import { Effect } from "effect";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useGameFx } from "~test/support/useGameFx";
import { configFn, prepareFx, attemptFx, productionUid } from "./OrderOutcome.test/fixture";

it("defers a self-ordering zero-duration Job to one completion per Tick cohort", () => {
	const config = configFn();
	const line = config.items.forge.production!.lines.find(({ uid }) => uid === productionUid)!;
	config.items.water.reactions = undefined;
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
	let identities = 0;
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareFx();
			identities = 0;
			const applied = yield* attemptFx(config, yield* readRuntimeFx());
			if (applied.type === "block") throw new Error("Expected accepted zero-duration work.");
			expect(identities).toBe(1);
			const first = yield* advanceRuntimeStepFx(applied.runtime);
			expect(identities).toBe(2);
			const second = yield* advanceRuntimeStepFx(first.runtime);
			return {
				applied,
				first,
				second,
			};
		}).pipe(
			useGameFx({
				config,
			}),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `deferred:${++identities}`),
			),
		),
	);
	expect(identities).toBe(3);
	for (const [index, step] of [
		result.applied,
		result.first,
		result.second,
	].entries()) {
		expect(step.runtime.jobs).toEqual([
			expect.objectContaining({
				id: `job:deferred:${index + 1}`,
				ownerItemId: "near",
				productionUid,
				remainingMs: 0,
			}),
		]);
		expect(step.facts.filter(({ type }) => type === "job:completed")).toHaveLength(
			index === 0 ? 0 : 1,
		);
	}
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
