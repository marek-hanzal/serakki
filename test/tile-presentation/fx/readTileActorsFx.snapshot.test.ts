import { Effect } from "effect";
import { expect, it } from "vitest";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readTileActorsFx } from "~/tile-presentation/fx/readTileActorsFx";
import { queueConfig, queueRuntimeFn, runtimeItemFn } from "./readTileActorsFx.queue.test/fixture";

it("shares one exact projection snapshot while hidden held rules change between unchanged owners", () => {
	const producer = queueConfig.itemById.get("producer");
	if (producer === undefined) throw new Error("Missing producer fixture.");
	const definition = {
		...producer,
		lines: producer.lines.map((line) => {
			if (line.uid === "instant")
				return {
					...line,
					rules: producer.lines[0].rules,
				};
			if (line.uid !== "material") return line;
			return {
				...line,
				input: line.input.map((input) =>
					input.type === "materials"
						? {
								...input,
								query: {
									...input.query,
									selector: {
										type: "item" as const,
										itemUid: "blocker",
									},
								},
							}
						: input,
				),
			};
		}),
	};
	const config = {
		...queueConfig,
		itemById: new Map(queueConfig.itemById).set("producer", definition),
	};
	const base = queueRuntimeFn();
	const owners = base.items.map((item) => ({
		...item,
		item: definition,
	}));
	const blocker = {
		...runtimeItemFn("held-blocker", "blocker"),
		location: {
			scope: "input" as const,
			ownerItemId: "c",
			lineUid: "material",
			inputIndex: 0,
		},
	};
	const first: RuntimeSchema.Type = {
		...base,
		items: [
			...owners,
			blocker,
		],
		jobs: [
			{
				id: "job:a",
				ownerItemId: "a",
				lineUid: "timed",
				durationMs: 1000,
				remainingMs: 500,
			},
		],
		jobQueue: [
			{
				id: "request:c",
				ownerItemId: "c",
				lineUid: "instant",
			},
		],
	};
	const second: RuntimeSchema.Type = {
		...first,
		items: [
			...owners,
			{
				...blocker,
				location: {
					...blocker.location,
					ownerItemId: "a",
				},
			},
		],
	};
	const readFx = (runtime: RuntimeSchema.Type, ambient: RuntimeSchema.Type) =>
		readTileActorsFx({
			game: {
				getResourceUrlFn: (uid: string) => `resource:${uid}`,
			},
			runtime,
		}).pipe(
			Effect.provideService(GameConfigFx, config),
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(ambient),
			}),
		);
	const before = Effect.runSync(readFx(first, second));
	const after = Effect.runSync(readFx(second, first));
	const repeated = Effect.runSync(readFx(first, second));
	expect(before.map(({ id }) => id)).toEqual([
		"a",
		"c",
	]);
	expect(before[0]).toMatchObject({
		running: false,
		badgeCount: 1,
		progressRatio: 0.5,
		primaryAction: {
			canEnqueue: false,
		},
	});
	expect(before[1]?.badgeCount).toBeUndefined();
	expect(before[1]?.primaryAction).toMatchObject({
		canEnqueue: true,
	});
	expect(after[0]).toMatchObject({
		running: true,
		badgeCount: 1,
		progressRatio: 0.5,
		primaryAction: {
			canEnqueue: true,
		},
	});
	expect(after[1]).toMatchObject({
		running: false,
		badgeCount: 1,
		primaryAction: {
			canEnqueue: false,
		},
	});
	expect(repeated).toEqual(before);
});
