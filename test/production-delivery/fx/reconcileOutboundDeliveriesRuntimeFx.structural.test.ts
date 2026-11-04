import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import {
	inputRuntimeTestConfig,
	sourceLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { runtimeFn } from "./advanceDeliveriesRuntimeFx.test/fixtures";
import {
	deliveryFn,
	producer,
	storedFn,
} from "./reconcileOutboundDeliveriesRuntimeFx.snapshot.test/fixture";

it("keeps claim winners through replacement compaction and append without poisoning a pinned sibling", () => {
	const prefix = {
		...producer,
		id: "prefix",
		location: sourceLocation(4),
	};
	const middle = {
		...prefix,
		id: "middle",
		location: {
			...prefix.location,
			position: {
				x: 4,
				y: 1,
			},
		},
	};
	const first = deliveryFn("z:first", 1);
	const second = deliveryFn("a:second", 2);
	const third = deliveryFn("m:third", 3);
	const stored = storedFn("stored");
	const base = runtimeFn([
		prefix,
		first,
		middle,
		producer,
		stored,
		second,
		third,
	]);
	const snapshot = structuredClone(base);
	const index = Effect.runSync(createRuntimeItemIndexFx());
	index.readPopulationFn(base.items);
	let revision = 0;
	const result = Effect.runSync(
		Effect.gen(function* () {
			const successor = {
				...prefix,
				id: "new:prefix",
			} satisfies BoardRuntimeItemSchema.Type;
			const fork = (yield* forceRemoveRuntimeItemFx({
				item: prefix,
				origin: prefix.location,
				replacement: successor,
				runtime: base,
			})).runtime;
			const secondSuccessor = {
				...middle,
				id: "new:middle",
			} satisfies BoardRuntimeItemSchema.Type;
			const child = (yield* forceRemoveRuntimeItemFx({
				item: middle,
				origin: middle.location,
				replacement: secondSuccessor,
				runtime: fork,
			})).runtime;
			// Abandon the child and revisit its pinned predecessor through the same capability.
			const predecessor = yield* reconcileOutboundDeliveriesRuntimeFx({
				runtime: fork,
			});
			const sibling = (yield* forceRemoveRuntimeItemFx({
				item: middle,
				origin: middle.location,
				replacement: {
					...middle,
					id: "sibling:middle",
				},
				runtime: fork,
			})).runtime;
			const baseline = yield* reconcileOutboundDeliveriesRuntimeFx({
				runtime: base,
			});
			return {
				fork,
				child,
				predecessor,
				sibling,
				baseline,
			};
		}).pipe(
			Effect.provideService(RuntimeItemIndexFx, index),
			Effect.provideService(GameConfigFx, prepareGameConfigFn(inputRuntimeTestConfig)),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `return:${++revision}`),
			),
		),
	);
	for (const runtime of [
		result.fork,
		result.child,
		result.predecessor,
		result.sibling,
		result.baseline,
	]) {
		expect(runtime.items.find(({ id }) => id === first.id)).toBe(first);
		expect(runtime.items.find(({ id }) => id === second.id)).toBe(second);
		expect(runtime.items.find(({ id }) => id === third.id)?.location).toMatchObject({
			phase: "returning",
			generation: 1,
		});
	}
	expect(result.predecessor).toBe(result.fork);
	expect(result.child.items.map(({ id }) => id)).toEqual([
		first.id,
		producer.id,
		stored.id,
		second.id,
		third.id,
		"new:prefix",
		"new:middle",
	]);
	expect(result.sibling.items.at(-1)?.id).toBe("sibling:middle");
	expect(base).toEqual(snapshot);
});
