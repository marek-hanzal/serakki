import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameTransition } from "~/game-session/type/GameSession";

import {
	boardLocation,
	createActor,
	createItem,
	createReconcilerHarness,
	__fixture_createdVisualState as createdVisualState,
	projectionProbeState as projectionState,
	transition,
} from "./createMainReconcilerFx.test/fixture";

describe("main reconciliation / snapshot ownership", () => {
	it("travels a Move merge source into its target before the ordinary departure fades", () => {
		const source = createItem("runtime:wolf", boardLocation);
		const targetLocation = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const target = createItem("runtime:sheep", targetLocation);
		const sourceActor = createActor(source);
		const targetActor = createActor(target);
		const harness = createReconcilerHarness({
			actor: sourceActor,
		});
		Effect.runSync(harness.store.setActorFx(targetActor));
		projectionState.main = [
			createItem(target.id, targetLocation, {
				itemUid: "eaten",
			}),
		];
		const runtimeItem = (item: typeof source) =>
			({
				id: item.id,
				item: {
					uid: item.itemUid,
				},
				location: item.location,
				revision: item.revision,
			}) as GameTransition["runtime"]["items"][number];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						{
							type: GameEventEnumSchema.enum.ItemMerged,
							space: 0,
							sourceItemId: source.id,
							sourceItemUid: source.itemUid,
							targetItemId: target.id,
							targetItemUid: target.itemUid,
							action: "consume",
							effect: "replace",
							resultItemUid: "eaten",
							via: "move",
						},
					],
					{
						previousItems: [
							runtimeItem(source),
							runtimeItem(target),
						],
						items: [
							runtimeItem(target),
						],
					},
				),
			),
		);
		expect(harness.travels).toHaveLength(1);
		expect(harness.travels[0]?.actor).toBe(sourceActor);
		expect(sourceActor.container.parent).toBe(harness.transientActorLayer);
		expect(harness.disappears).toHaveLength(0);
		expect(targetActor.item.itemUid).toBe(target.itemUid);
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));
		expect(targetActor.item.itemUid).toBe(target.itemUid);
		harness.travels[0]?.onCompleteFn?.();
		expect(targetActor.item.itemUid).toBe("eaten");
		expect(harness.disappears).toHaveLength(1);
		harness.disappears[0]?.onCompleteFn?.();
		expect(sourceActor.container.destroyed).toBe(true);
	});
	it("reaches a target created earlier in the same commit before showing its result", () => {
		const source = createItem("runtime:source", boardLocation);
		const targetLocation = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const target = createItem("runtime:new-target", targetLocation);
		const harness = createReconcilerHarness({
			actor: createActor(source),
		});
		projectionState.main = [
			createItem(target.id, targetLocation, {
				itemUid: "result",
			}),
		];
		const sourceRuntime = {
			id: source.id,
			item: {
				uid: source.itemUid,
			},
			location: source.location,
			revision: source.revision,
		} as GameTransition["runtime"]["items"][number];
		const targetRuntime = {
			id: target.id,
			item: {
				uid: target.itemUid,
			},
			location: target.location,
			revision: target.revision,
		} as GameTransition["runtime"]["items"][number];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						{
							type: GameEventEnumSchema.enum.ItemMerged,
							space: 0,
							sourceItemId: source.id,
							sourceItemUid: source.itemUid,
							targetItemId: target.id,
							targetItemUid: target.itemUid,
							targetLocation,
							action: "consume",
							effect: "replace",
							resultItemUid: "result",
							via: "move",
						},
					],
					{
						previousItems: [
							sourceRuntime,
						],
						items: [
							targetRuntime,
						],
					},
				),
			),
		);
		expect(harness.travels).toHaveLength(1);
		expect(harness.store.actors.get(target.id)).toBeUndefined();
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.store.actors.get(target.id)?.item.itemUid).toBe("result");
	});
	it("holds a Move merge target until its surviving source makes contact", () => {
		const source = createItem("runtime:beagle", boardLocation);
		const target = createItem("runtime:fawn", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const sourceActor = createActor(source);
		const targetActor = createActor(target);
		const harness = createReconcilerHarness({
			actor: sourceActor,
		});
		Effect.runSync(harness.store.setActorFx(targetActor));
		projectionState.main = [
			source,
			createItem(target.id, target.location, {
				itemUid: "grown",
			}),
		];
		const items = [
			source,
			target,
		].map((item) => ({
			id: item.id,
			item: {
				uid: item.itemUid,
			},
			location: item.location,
			revision: item.revision,
		})) as GameTransition["runtime"]["items"];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						{
							type: GameEventEnumSchema.enum.ItemMerged,
							space: 0,
							sourceItemId: source.id,
							sourceItemUid: source.itemUid,
							targetItemId: target.id,
							targetItemUid: target.itemUid,
							action: "use",
							effect: "replace",
							resultItemUid: "grown",
							via: "move",
						},
					],
					{
						previousItems: items,
						items,
					},
				),
			),
		);
		expect(harness.travels).toHaveLength(1);
		expect(harness.travels[0]?.actor).toBe(sourceActor);
		expect(targetActor.item.itemUid).toBe(target.itemUid);
		harness.travels[0]?.onCompleteFn?.();
		expect(targetActor.item.itemUid).toBe("grown");
		expect(harness.travels).toHaveLength(2);
		expect(harness.travels[1]?.actor).toBe(sourceActor);
	});
	it("queues another committed contact behind an unfinished source flight", () => {
		const source = createItem("runtime:source", boardLocation);
		const first = createItem("runtime:first", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const second = createItem("runtime:second", {
			...boardLocation,
			position: {
				x: 2,
				y: 0,
			},
		});
		const harness = createReconcilerHarness({
			actor: createActor(source),
		});
		const firstActor = createActor(first);
		const secondActor = createActor(second);
		Effect.runSync(harness.store.setActorFx(firstActor));
		Effect.runSync(harness.store.setActorFx(secondActor));
		const items = [
			source,
			first,
			second,
		].map((item) => ({
			id: item.id,
			item: {
				uid: item.itemUid,
			},
			location: item.location,
			revision: item.revision,
		})) as GameTransition["runtime"]["items"];
		const merged = (target: typeof first) => ({
			type: GameEventEnumSchema.enum.ItemMerged,
			space: 0,
			sourceItemId: source.id,
			sourceItemUid: source.itemUid,
			targetItemId: target.id,
			targetItemUid: target.itemUid,
			action: "use" as const,
			effect: "replace" as const,
			resultItemUid: `${target.id}-result`,
			via: "move" as const,
		});
		projectionState.main = [
			source,
			createItem(first.id, first.location, {
				itemUid: "first-result",
			}),
			second,
		];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						merged(first),
					],
					{
						previousItems: items,
						items,
					},
				),
			),
		);
		projectionState.main = [
			projectionState.main[0]!,
			projectionState.main[1]!,
			createItem(second.id, second.location, {
				itemUid: "second-result",
			}),
		];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					3,
					[
						merged(second),
					],
					{
						previousItems: items,
						items,
					},
				),
			),
		);
		expect(harness.travels).toHaveLength(1);
		harness.travels[0]?.onCompleteFn?.();
		expect(firstActor.item.itemUid).toBe("first-result");
		expect(secondActor.item.itemUid).toBe(second.itemUid);
		expect(harness.travels).toHaveLength(2);
		harness.travels[1]?.onCompleteFn?.();
		expect(secondActor.item.itemUid).toBe("second-result");
	});
	it("releases pending Move contact state when a new Board arrives", () => {
		const source = createItem("runtime:ghost", boardLocation);
		const target = createItem("runtime:portal", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const harness = createReconcilerHarness({
			actor: createActor(source),
		});
		Effect.runSync(harness.store.setActorFx(createActor(target)));
		projectionState.main = [
			target,
		];
		const items = [
			source,
			target,
		].map((item) => ({
			id: item.id,
			item: {
				uid: item.itemUid,
			},
			location: item.location,
			revision: item.revision,
		})) as GameTransition["runtime"]["items"];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						{
							type: GameEventEnumSchema.enum.ItemMerged,
							space: 0,
							sourceItemId: source.id,
							sourceItemUid: source.itemUid,
							targetItemId: target.id,
							targetItemUid: target.itemUid,
							action: "space",
							effect: "keep",
							via: "move",
						},
					],
					{
						previousItems: items,
						items: items.slice(1),
					},
				),
			),
		);
		expect(harness.travels).toHaveLength(1);
		const moved = createItem(source.id, {
			...boardLocation,
			space: 1,
		});
		projectionState.main = [
			moved,
		];
		Effect.runSync(harness.reconciler.boardArriveFx(transition(3)));
		const arrivedActor = harness.store.actors.get(source.id);
		expect(arrivedActor).toBeDefined();
		projectionState.main = [
			createItem(source.id, moved.location, {
				itemUid: "changed",
			}),
		];
		Effect.runSync(harness.reconciler.reconcileFx(transition(4)));
		expect(arrivedActor?.item.itemUid).toBe("changed");
	});
	it("presents two Move contacts from one source in their committed order", () => {
		const source = createItem("runtime:source", boardLocation);
		const first = createItem("runtime:first", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const second = createItem("runtime:second", {
			...boardLocation,
			position: {
				x: 2,
				y: 0,
			},
		});
		const harness = createReconcilerHarness({
			actor: createActor(source),
		});
		const firstActor = createActor(first);
		const secondActor = createActor(second);
		Effect.runSync(harness.store.setActorFx(firstActor));
		Effect.runSync(harness.store.setActorFx(secondActor));
		projectionState.main = [
			createItem(first.id, first.location, {
				itemUid: "first-result",
			}),
			createItem(second.id, second.location, {
				itemUid: "second-result",
			}),
		];
		const items = [
			source,
			first,
			second,
		].map((item) => ({
			id: item.id,
			item: {
				uid: item.itemUid,
			},
			location: item.location,
			revision: item.revision,
		})) as GameTransition["runtime"]["items"];
		const merged = (target: typeof first, action: "use" | "consume") => ({
			type: GameEventEnumSchema.enum.ItemMerged,
			space: 0,
			sourceItemId: source.id,
			sourceItemUid: source.itemUid,
			targetItemId: target.id,
			targetItemUid: target.itemUid,
			action,
			effect: "replace" as const,
			resultItemUid: `${target.id}-result`,
			via: "move" as const,
		});
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						merged(first, "use"),
						merged(second, "consume"),
					],
					{
						previousItems: items,
						items: items.slice(1),
					},
				),
			),
		);
		expect(harness.travels).toHaveLength(1);
		expect(firstActor.item.itemUid).toBe(first.itemUid);
		expect(secondActor.item.itemUid).toBe(second.itemUid);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.travels).toHaveLength(2);
		expect(firstActor.item.itemUid).toBe("first-result");
		expect(secondActor.item.itemUid).toBe(second.itemUid);
		harness.travels[1]?.onCompleteFn?.();
		expect(secondActor.item.itemUid).toBe("second-result");
	});
	it("waits for an incoming Move contact before its target departs", () => {
		const a = createItem("runtime:a", boardLocation);
		const b = createItem("runtime:b", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const c = createItem("runtime:c", {
			...boardLocation,
			position: {
				x: 2,
				y: 0,
			},
		});
		const harness = createReconcilerHarness({
			actor: createActor(a),
		});
		Effect.runSync(harness.store.setActorFx(createActor(b)));
		Effect.runSync(harness.store.setActorFx(createActor(c)));
		projectionState.main = [
			c,
		];
		const items = [
			a,
			b,
			c,
		].map((item) => ({
			id: item.id,
			item: {
				uid: item.itemUid,
			},
			location: item.location,
			revision: item.revision,
		})) as GameTransition["runtime"]["items"];
		const merged = (source: typeof a, target: typeof a) => ({
			type: GameEventEnumSchema.enum.ItemMerged,
			space: 0,
			sourceItemId: source.id,
			sourceItemUid: source.itemUid,
			targetItemId: target.id,
			targetItemUid: target.itemUid,
			action: "consume" as const,
			effect: "keep" as const,
			via: "move" as const,
		});
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						merged(a, b),
						merged(b, c),
					],
					{
						previousItems: items,
						items: [
							items[2]!,
						],
					},
				),
			),
		);
		expect(harness.travels.map(({ actor }) => actor.item.id)).toEqual([
			a.id,
		]);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.travels.map(({ actor }) => actor.item.id)).toEqual([
			a.id,
			b.id,
		]);
	});
	it("keeps cross-commit target departure behind an unfinished incoming contact", () => {
		const a = createItem("runtime:a", boardLocation);
		const b = createItem("runtime:b", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const c = createItem("runtime:c", {
			...boardLocation,
			position: {
				x: 2,
				y: 0,
			},
		});
		const harness = createReconcilerHarness({
			actor: createActor(a),
		});
		Effect.runSync(harness.store.setActorFx(createActor(b)));
		Effect.runSync(harness.store.setActorFx(createActor(c)));
		const items = [
			a,
			b,
			c,
		].map((item) => ({
			id: item.id,
			item: {
				uid: item.itemUid,
			},
			location: item.location,
			revision: item.revision,
		})) as GameTransition["runtime"]["items"];
		const merged = (source: typeof a, target: typeof a) => ({
			type: GameEventEnumSchema.enum.ItemMerged,
			space: 0,
			sourceItemId: source.id,
			sourceItemUid: source.itemUid,
			targetItemId: target.id,
			targetItemUid: target.itemUid,
			action: "consume" as const,
			effect: "keep" as const,
			via: "move" as const,
		});
		projectionState.main = [
			b,
			c,
		];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						merged(a, b),
					],
					{
						previousItems: items,
						items: items.slice(1),
					},
				),
			),
		);
		projectionState.main = [
			c,
		];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					3,
					[
						merged(b, c),
					],
					{
						previousItems: items.slice(1),
						items: items.slice(2),
					},
				),
			),
		);
		expect(harness.travels.map(({ actor }) => actor.item.id)).toEqual([
			a.id,
		]);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.travels.map(({ actor }) => actor.item.id)).toEqual([
			a.id,
			b.id,
		]);
	});
	it("does not let a later incoming contact block an earlier queued departure", () => {
		const a = createItem("runtime:a", boardLocation);
		const b = createItem("runtime:b", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const c = createItem("runtime:c", {
			...boardLocation,
			position: {
				x: 2,
				y: 0,
			},
		});
		const harness = createReconcilerHarness({
			actor: createActor(a),
		});
		Effect.runSync(harness.store.setActorFx(createActor(b)));
		Effect.runSync(harness.store.setActorFx(createActor(c)));
		projectionState.main = [
			a,
			b,
			c,
		];
		const items = [
			a,
			b,
			c,
		].map((item) => ({
			id: item.id,
			item: {
				uid: item.itemUid,
			},
			location: item.location,
			revision: item.revision,
		})) as GameTransition["runtime"]["items"];
		const merged = (source: typeof a, target: typeof a) => ({
			type: GameEventEnumSchema.enum.ItemMerged,
			space: 0,
			sourceItemId: source.id,
			sourceItemUid: source.itemUid,
			targetItemId: target.id,
			targetItemUid: target.itemUid,
			action: "use" as const,
			effect: "keep" as const,
			via: "move" as const,
		});
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						merged(a, b),
					],
					{
						previousItems: items,
						items,
					},
				),
			),
		);
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					3,
					[
						merged(b, c),
					],
					{
						previousItems: items,
						items,
					},
				),
			),
		);
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					4,
					[
						merged(c, b),
					],
					{
						previousItems: items,
						items,
					},
				),
			),
		);
		expect(harness.travels.map(({ actor }) => actor.item.id)).toEqual([
			a.id,
		]);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.travels.map(({ actor }) => actor.item.id).slice(0, 2)).toEqual([
			a.id,
			b.id,
		]);
	});
	it("starts the first committed contact when two surviving movers target each other", () => {
		const a = createItem("runtime:a", boardLocation);
		const b = createItem("runtime:b", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const harness = createReconcilerHarness({
			actor: createActor(a),
		});
		Effect.runSync(harness.store.setActorFx(createActor(b)));
		projectionState.main = [
			a,
			b,
		];
		const items = [
			a,
			b,
		].map((item) => ({
			id: item.id,
			item: {
				uid: item.itemUid,
			},
			location: item.location,
			revision: item.revision,
		})) as GameTransition["runtime"]["items"];
		const merged = (source: typeof a, target: typeof a) => ({
			type: GameEventEnumSchema.enum.ItemMerged,
			space: 0,
			sourceItemId: source.id,
			sourceItemUid: source.itemUid,
			targetItemId: target.id,
			targetItemUid: target.itemUid,
			action: "use" as const,
			effect: "keep" as const,
			via: "move" as const,
		});
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						merged(a, b),
						merged(b, a),
					],
					{
						previousItems: items,
						items,
					},
				),
			),
		);
		expect(harness.travels.map(({ actor }) => actor.item.id)).toEqual([
			a.id,
		]);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.travels.map(({ actor }) => actor.item.id).slice(0, 2)).toEqual([
			a.id,
			b.id,
		]);
	});
	it("keeps a shared Move target unchanged until both source flights land", () => {
		const a = createItem("runtime:first", boardLocation);
		const b = createItem("runtime:second", {
			...boardLocation,
			position: {
				x: 0,
				y: 1,
			},
		});
		const target = createItem("runtime:target", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const targetActor = createActor(target);
		const harness = createReconcilerHarness({
			actor: createActor(a),
		});
		Effect.runSync(harness.store.setActorFx(createActor(b)));
		Effect.runSync(harness.store.setActorFx(targetActor));
		projectionState.main = [
			createItem(target.id, target.location, {
				itemUid: "final",
			}),
		];
		const items = [
			a,
			b,
			target,
		].map((item) => ({
			id: item.id,
			item: {
				uid: item.itemUid,
			},
			location: item.location,
			revision: item.revision,
		})) as GameTransition["runtime"]["items"];
		const merged = (source: typeof a) => ({
			type: GameEventEnumSchema.enum.ItemMerged,
			space: 0,
			sourceItemId: source.id,
			sourceItemUid: source.itemUid,
			targetItemId: target.id,
			targetItemUid: target.itemUid,
			action: "consume" as const,
			effect: "replace" as const,
			resultItemUid: "final",
			via: "move" as const,
		});
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						merged(a),
						merged(b),
					],
					{
						previousItems: items,
						items: [
							items[2]!,
						],
					},
				),
			),
		);
		expect(harness.travels).toHaveLength(2);
		harness.travels[0]?.onCompleteFn?.();
		expect(targetActor.item.itemUid).toBe(target.itemUid);
		harness.travels[1]?.onCompleteFn?.();
		expect(targetActor.item.itemUid).toBe("final");
	});
	it("applies same-frame add, update, and removal from the canonical snapshot", () => {
		const previous = createItem("runtime:update", boardLocation);
		const current = createItem(previous.id, boardLocation, {
			revision: "revision:update:4",
		});
		const removed = createItem("runtime:removed", boardLocation);
		const added = createItem("runtime:added", boardLocation);
		const harness = createReconcilerHarness({
			actor: createActor(previous),
		});
		Effect.runSync(harness.store.setActorFx(createActor(removed)));
		projectionState.main = [
			current,
			added,
		];

		Effect.runSync(harness.reconciler.reconcileFx(transition(2)));

		expect([
			...harness.actors.keys(),
		]).toEqual([
			current.id,
			added.id,
		]);
		expect(harness.actors.get(current.id)?.item.revision).toBe(current.revision);
		expect(harness.actors.get(added.id)?.item).toEqual(added);
		expect(harness.requestRefresh).toHaveBeenCalledOnce();
	});
	it("retires a transported identity before placing it in another Space", () => {
		const previous = createItem("runtime:traveler", boardLocation);
		const destination = createItem(previous.id, {
			...boardLocation,
			space: 1,
		});
		const sourceActor = createActor(previous);
		const harness = createReconcilerHarness({
			actor: sourceActor,
			pose: {
				size: 80,
				x: 420,
				y: 340,
			},
		});
		projectionState.main = [
			destination,
		];

		Effect.runSync(harness.reconciler.boardArriveFx(transition(2)));

		const destinationActor = harness.actors.get(previous.id);
		expect(destinationActor).toBeDefined();
		expect(destinationActor).not.toBe(sourceActor);
		expect(sourceActor.container.destroyed).toBe(true);
		expect(harness.detached).toEqual([
			sourceActor,
		]);
		expect(destinationActor?.container.parent).toBe(harness.layer);
		expect(destinationActor?.container.position).toMatchObject({
			x: 420,
			y: 340,
		});
	});
	it("keeps a held actor at the pointer and places it after interaction ends", () => {
		const previous = createItem("runtime:held", boardLocation);
		const updated = createItem(previous.id, boardLocation, {
			revision: "revision:held:2",
		});
		const actor = createActor(previous);
		actor.dragging = true;
		actor.container.position.set(240, 130);
		const harness = createReconcilerHarness({
			actor,
			pose: {
				size: 80,
				x: 420,
				y: 340,
			},
		});
		projectionState.main = [
			updated,
		];

		Effect.runSync(harness.reconciler.reconcileFx(transition(2)));
		expect(actor.container.position).toMatchObject({
			x: 240,
			y: 130,
		});
		expect(actor.item.revision).toBe(updated.revision);
		expect(harness.writes.filter(({ channel }) => channel === "pose")).toEqual([]);

		actor.dragging = false;
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));
		expect(actor.container.position).toMatchObject({
			x: 420,
			y: 340,
		});
		expect(actor.container.parent).toBe(harness.layer);
	});
	it("travels a committed move after its accepted drop releases the held pose", () => {
		const previous = createItem("runtime:held-move", boardLocation);
		const destination = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const target = createItem("runtime:held-target", destination);
		const targetActor = createActor(target);
		targetActor.dragging = true;
		targetActor.container.position.set(500, 200);
		const actor = createActor(previous);
		actor.dragging = true;
		actor.container.position.set(240, 130);
		const harness = createReconcilerHarness({
			actor,
			pose: {
				size: 80,
				x: 420,
				y: 340,
			},
		});
		Effect.runSync(harness.store.setActorFx(targetActor));
		projectionState.main = [
			createItem(previous.id, destination),
			createItem(target.id, {
				...boardLocation,
				position: {
					x: 2,
					y: 0,
				},
			}),
		];

		Effect.runSync(harness.reconciler.reconcileFx(transition(2)));
		expect(actor.container.position).toMatchObject({
			x: 240,
			y: 130,
		});
		expect(harness.travels).toEqual([]);

		actor.dragging = false;
		Effect.runSync(harness.reconciler.hydrateFx(transition(2)));
		expect(harness.travels).toHaveLength(1);
		expect(harness.hoverClears).toContain(actor);
		expect(actor.container.position).toMatchObject({
			x: 240,
			y: 130,
		});
		expect(actor.container.parent).toBe(harness.transientActorLayer);
		expect(harness.travels[0]?.readTargetFn()).toMatchObject({
			x: 500,
			y: 200,
		});
		const hoverRefreshesBeforeArrival = harness.refreshHover.mock.calls.length;
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.refreshHover).toHaveBeenCalledTimes(hoverRefreshesBeforeArrival + 1);
	});

	it("pops spawned outputs at their destinations after their producer disappears", () => {
		const producer = createItem("runtime:producer", boardLocation);
		const first = createItem("runtime:first-output", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const second = createItem("runtime:second-output", {
			...boardLocation,
			position: {
				x: 2,
				y: 0,
			},
		});
		const producerActor = createActor(producer);
		producerActor.container.position.set(120, 140);
		const harness = createReconcilerHarness({
			actor: producerActor,
			pose: {
				size: 80,
				x: 420,
				y: 340,
			},
		});
		projectionState.main = [
			first,
			second,
		];
		const events = [
			first,
			second,
		].map((item) => ({
			type: GameEventEnumSchema.enum.ItemSpawned,
			itemId: item.id,
			itemUid: item.itemUid,
			originItemId: producer.id,
			location: item.location,
		}));

		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [
					{
						type: GameEventEnumSchema.enum.ItemDepleted,
						itemId: producer.id,
						itemUid: producer.itemUid,
						location: producer.location,
					},
					...events,
				]),
			),
		);
		expect(harness.disappears).toHaveLength(1);
		expect(harness.disappears[0]?.actor).toBe(producerActor);
		expect(producerActor.container.destroyed).toBe(false);
		expect(harness.arrivals).toEqual([]);
		expect(harness.crossfades).toEqual([]);
		expect(harness.appears.map(({ actor }) => actor.item.id)).toEqual([
			first.id,
			second.id,
		]);
		for (const { actor } of harness.appears) {
			expect(actor.container.parent).toBe(harness.layer);
			expect(actor.container.position).toMatchObject({
				x: 420,
				y: 340,
			});
		}
	});
	it("pops an output when its depleted owner had already left the Board", () => {
		const other = createItem("runtime:other", boardLocation);
		const output = createItem("runtime:output", {
			...boardLocation,
			position: {
				x: 2,
				y: 0,
			},
		});
		const harness = createReconcilerHarness({
			actor: createActor(other),
		});
		projectionState.main = [
			other,
			output,
		];
		const departedOwner = {
			id: "runtime:producer",
			item: {
				uid: "water",
			},
			location: {
				scope: "terminal",
				origin: boardLocation,
			},
		} as GameTransition["runtime"]["items"][number];

		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						{
							type: GameEventEnumSchema.enum.ItemDepleted,
							itemId: departedOwner.id,
							itemUid: "water",
							location: boardLocation,
						},
						{
							type: GameEventEnumSchema.enum.ItemSpawned,
							itemId: output.id,
							itemUid: output.itemUid,
							originItemId: departedOwner.id,
							location: output.location,
						},
					],
					{
						previousItems: [
							departedOwner,
						],
						items: [],
					},
				),
			),
		);

		expect(harness.arrivals).toEqual([]);
		expect(harness.appears.map(({ actor }) => actor.item.id)).toEqual([
			output.id,
		]);
		expect(harness.actors.get(other.id)).toBeDefined();
	});
	it("flies an output from a surviving origin even when another actor leaves its destination", () => {
		const origin = createItem("runtime:origin", boardLocation);
		const destination = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const outgoing = createItem("runtime:outgoing", destination);
		const output = createItem("runtime:output", destination);
		const harness = createReconcilerHarness({
			actor: createActor(origin),
		});
		Effect.runSync(harness.store.setActorFx(createActor(outgoing)));
		projectionState.main = [
			origin,
			output,
		];

		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [
					{
						type: GameEventEnumSchema.enum.ItemSpawned,
						itemId: output.id,
						itemUid: output.itemUid,
						originItemId: origin.id,
						location: destination,
					},
				]),
			),
		);

		expect(harness.arrivals).toHaveLength(1);
		expect(harness.arrivals[0]?.origin).toMatchObject({
			x: 40,
			y: 60,
		});
		expect(harness.crossfades).toEqual([]);
		expect(harness.disappears).toHaveLength(1);
	});
	it("flies an item placed from storage when its origin is visible", () => {
		const origin = createItem("runtime:origin", boardLocation);
		const destination = {
			...boardLocation,
			position: {
				x: 2,
				y: 0,
			},
		};
		const placed = createItem("runtime:placed", destination);
		const harness = createReconcilerHarness({
			actor: createActor(origin),
		});
		projectionState.main = [
			origin,
			placed,
		];

		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [
					{
						type: GameEventEnumSchema.enum.ItemPlaced,
						itemId: placed.id,
						itemUid: placed.itemUid,
						originItemId: origin.id,
						previousLocation: {
							scope: "input",
							ownerItemId: origin.id,
							lineUid: "line:input",
							inputIndex: 0,
						},
						location: destination,
					},
				]),
			),
		);

		expect(harness.arrivals).toHaveLength(1);
		expect(harness.arrivals[0]?.actor.item.id).toBe(placed.id);
		expect(harness.appears).toEqual([]);
	});
	it("keeps an originated actor noninteractive when it departs mid-flight", () => {
		const origin = createItem("runtime:origin", boardLocation);
		const output = createItem("runtime:output", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const harness = createReconcilerHarness({
			actor: createActor(origin),
		});
		projectionState.main = [
			origin,
			output,
		];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [
					{
						type: GameEventEnumSchema.enum.ItemSpawned,
						itemId: output.id,
						itemUid: output.itemUid,
						originItemId: origin.id,
						location: output.location,
					},
				]),
			),
		);
		const outputActor = harness.actors.get(output.id);
		expect(outputActor?.container.eventMode).toBe("none");
		projectionState.main = [
			origin,
		];
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));
		expect(outputActor?.container.eventMode).toBe("none");
	});
	it("pulls an admitted autofill source toward its live owner", () => {
		const source = createItem("runtime:source", boardLocation);
		const ownerLocation = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const owner = createItem("runtime:owner", ownerLocation);
		const sourceActor = createActor(source);
		sourceActor.container.pivot.set(10, 5);
		const ownerActor = createActor(owner);
		ownerActor.dragging = true;
		ownerActor.container.position.set(300, 160);
		ownerActor.container.pivot.set(20, 10);
		ownerActor.container.scale.set(1.25);
		const harness = createReconcilerHarness({
			actor: sourceActor,
		});
		Effect.runSync(harness.store.setActorFx(ownerActor));
		projectionState.main = [
			owner,
		];
		const runtimeItem = (item: typeof source, location: unknown) =>
			({
				id: item.id,
				item: {
					uid: item.itemUid,
				},
				location,
				revision: item.revision,
			}) as GameTransition["runtime"]["items"][number];
		const previousItems = [
			runtimeItem(source, source.location),
			runtimeItem(owner, owner.location),
		];
		const items = [
			runtimeItem(source, {
				scope: "delivery",
				phase: "outbound",
				origin: boardLocation,
				target: {
					kind: "line-input",
					ownerItemId: owner.id,
					lineUid: "line:input",
					inputIndex: 0,
				},
			}),
			runtimeItem(owner, owner.location),
		];

		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [], {
					previousItems,
					items,
				}),
			),
		);

		expect(harness.travels).toHaveLength(1);
		expect(harness.travels[0]?.actor).toBe(sourceActor);
		expect(harness.disappears).toEqual([]);
		expect(harness.travels[0]?.readTargetFn()).toMatchObject({
			size: 100,
			x: 287.5,
			y: 153.75,
		});
		ownerActor.container.position.set(320, 180);
		expect(harness.travels[0]?.readTargetFn()).toMatchObject({
			x: 307.5,
			y: 173.75,
		});
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.disappears).toHaveLength(1);
		expect(sourceActor.container.destroyed).toBe(false);
		harness.disappears[0]?.onCompleteFn?.();
		expect(sourceActor.container.destroyed).toBe(true);
	});
	it("retires an autofill flight before the same identity returns to the Board", () => {
		const source = createItem("runtime:quick-return", boardLocation);
		const owner = createItem("runtime:owner", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const sourceActor = createActor(source);
		const harness = createReconcilerHarness({
			actor: sourceActor,
		});
		Effect.runSync(harness.store.setActorFx(createActor(owner)));
		projectionState.main = [
			owner,
		];
		const runtimeItem = (location: unknown) =>
			({
				id: source.id,
				item: {
					uid: source.itemUid,
				},
				location,
				revision: source.revision,
			}) as GameTransition["runtime"]["items"][number];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [], {
					previousItems: [
						runtimeItem(boardLocation),
					],
					items: [
						runtimeItem({
							scope: "delivery",
							phase: "outbound",
							origin: boardLocation,
							target: {
								kind: "line-input",
								ownerItemId: owner.id,
							},
						}),
						{
							id: owner.id,
							item: {
								uid: owner.itemUid,
							},
							location: owner.location,
						} as GameTransition["runtime"]["items"][number],
					],
				}),
			),
		);
		expect(harness.travels).toHaveLength(1);
		projectionState.main = [
			owner,
			source,
		];
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));

		expect(sourceActor.container.destroyed).toBe(true);
		expect(harness.canceledActors).toContain(sourceActor);
		expect(harness.actors.get(source.id)).not.toBe(sourceActor);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.disappears).toEqual([]);
	});
	it("crossfades an unoriginated different identity committed into the same slot", () => {
		const consumed = createItem("runtime:producer", boardLocation);
		const output = createItem("runtime:output", boardLocation);
		const outgoing = createActor(consumed);
		const harness = createReconcilerHarness({
			actor: outgoing,
		});
		projectionState.main = [
			output,
		];

		Effect.runSync(harness.reconciler.reconcileFx(transition(2)));

		const incoming = harness.actors.get(output.id);
		expect(harness.crossfades).toHaveLength(1);
		expect(harness.crossfades[0]).toMatchObject({
			incoming,
			outgoing,
		});
		expect(harness.appears).toEqual([]);
		expect(harness.disappears).toEqual([]);
		expect(outgoing.container.destroyed).toBe(false);
		harness.crossfades[0]?.onCompleteFn?.();
		expect(outgoing.container.destroyed).toBe(true);
		expect(incoming?.container.destroyed).toBe(false);
	});
	it("disappears a depleted identity and pops its new output in the same slot", () => {
		const consumed = createItem("runtime:producer", boardLocation);
		const output = createItem("runtime:output", boardLocation);
		const outgoing = createActor(consumed);
		const harness = createReconcilerHarness({
			actor: outgoing,
		});
		projectionState.main = [
			output,
		];

		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [
					{
						type: GameEventEnumSchema.enum.ItemDepleted,
						itemId: consumed.id,
						itemUid: consumed.itemUid,
						location: consumed.location,
					},
					{
						type: GameEventEnumSchema.enum.ItemSpawned,
						itemId: output.id,
						itemUid: output.itemUid,
						originItemId: consumed.id,
						location: output.location,
					},
				]),
			),
		);

		expect(harness.disappears.map(({ actor }) => actor)).toEqual([
			outgoing,
		]);
		expect(harness.appears.map(({ actor }) => actor.item.id)).toEqual([
			output.id,
		]);
		expect(harness.arrivals).toEqual([]);
		expect(harness.crossfades).toEqual([]);
		harness.disappears[0]?.onCompleteFn?.();
		expect(outgoing.container.destroyed).toBe(true);
		expect(harness.actors.get(output.id)?.container.destroyed).toBe(false);
	});
	it("pops a new identity without a visible origin actor when its destination is vacated", () => {
		const outgoing = createItem("runtime:outgoing", boardLocation);
		const origin = createItem("runtime:origin", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const output = createItem("runtime:output", boardLocation);
		const outgoingActor = createActor(outgoing);
		const harness = createReconcilerHarness({
			actor: outgoingActor,
		});
		projectionState.main = [
			origin,
			output,
		];

		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [
					{
						type: GameEventEnumSchema.enum.ItemSpawned,
						itemId: output.id,
						itemUid: output.itemUid,
						originItemId: origin.id,
						location: output.location,
					},
				]),
			),
		);

		expect(harness.disappears.map(({ actor }) => actor)).toEqual([
			outgoingActor,
		]);
		expect(harness.appears.map(({ actor }) => actor.item.id)).toContain(output.id);
		expect(harness.arrivals).toEqual([]);
		expect(harness.crossfades).toEqual([]);
	});
	it("retargets committed travel to a dragged former slot occupant", () => {
		const source = createItem("runtime:source", boardLocation);
		const destination = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const target = createItem("runtime:target", destination);
		const targetActor = createActor(target);
		targetActor.dragging = true;
		targetActor.container.position.set(240, 130);
		const sourceActor = createActor(source);
		sourceActor.container.pivot.set(10, 5);
		const harness = createReconcilerHarness({
			actor: sourceActor,
			pose: {
				size: 80,
				x: 420,
				y: 340,
			},
		});
		Effect.runSync(harness.store.setActorFx(targetActor));
		projectionState.main = [
			createItem(source.id, destination),
			createItem(target.id, {
				...boardLocation,
				position: {
					x: 2,
					y: 0,
				},
			}),
		];

		Effect.runSync(harness.reconciler.reconcileFx(transition(2)));

		expect(harness.travels).toHaveLength(1);
		expect(harness.travels[0]?.readTargetFn()).toMatchObject({
			x: 250,
			y: 135,
		});
		targetActor.container.position.set(260, 150);
		expect(harness.travels[0]?.readTargetFn()).toMatchObject({
			x: 270,
			y: 155,
		});
		expect(targetActor.container.position).toMatchObject({
			x: 260,
			y: 150,
		});
	});
	it("replaces an active presentation travel when its canonical destination changes", () => {
		const source = createItem("runtime:source", boardLocation);
		const destination = {
			...boardLocation,
			position: {
				x: 2,
				y: 0,
			},
		};
		const target = createItem("runtime:target", destination);
		const targetActor = createActor(target);
		targetActor.dragging = true;
		targetActor.container.position.set(240, 130);
		const harness = createReconcilerHarness({
			actor: createActor(source),
		});
		Effect.runSync(harness.store.setActorFx(targetActor));
		projectionState.main = [
			createItem(source.id, {
				...boardLocation,
				position: {
					x: 1,
					y: 0,
				},
			}),
			target,
		];
		Effect.runSync(harness.reconciler.reconcileFx(transition(2)));
		expect(harness.travels).toHaveLength(1);

		projectionState.main = [
			createItem(source.id, destination),
			createItem(target.id, {
				...boardLocation,
				position: {
					x: 3,
					y: 0,
				},
			}),
		];
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));

		expect(harness.travels).toHaveLength(2);
		expect(harness.travels[1]?.readTargetFn()).toMatchObject({
			x: 240,
			y: 130,
		});
	});
	it("keeps outgoing actors alive until the Board barrier", () => {
		const item = createItem("runtime:outgoing", boardLocation);
		const actor = createActor(item);
		const harness = createReconcilerHarness({
			actor,
		});

		Effect.runSync(harness.reconciler.exitVisibleItemsFx);

		expect(harness.disappears).toHaveLength(1);
		expect(harness.actors.get(item.id)).toBe(actor);
		expect(actor.container.destroyed).toBe(false);
	});
	it("does not allocate another actor for an identical repeated snapshot", () => {
		const previous = createItem("runtime:previous", boardLocation);
		const added = createItem("runtime:added", boardLocation);
		const harness = createReconcilerHarness({
			actor: createActor(previous),
		});
		projectionState.main = [
			added,
		];

		Effect.runSync(harness.reconciler.reconcileFx(transition(2)));
		const createdVisualCount = createdVisualState.created.length;
		const addedInstanceId = harness.actors.get(added.id)?.instanceId;
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));

		expect(createdVisualState.created).toHaveLength(createdVisualCount);
		expect(harness.actors.get(added.id)?.instanceId).toBe(addedInstanceId);
	});
	it("keeps a closed owner inert while a remounted owner reconciles the current snapshot", () => {
		const previous = createItem("runtime:remount", boardLocation);
		const current = createItem(previous.id, boardLocation, {
			revision: "revision:remount:5",
		});
		const closedHarness = createReconcilerHarness({
			actor: createActor(previous),
		});
		projectionState.main = [
			current,
		];

		Effect.runSync(closedHarness.reconciler.closeFx);
		Effect.runSync(closedHarness.reconciler.reconcileFx(transition(2)));
		expect(closedHarness.actors.get(previous.id)?.item.revision).toBe(previous.revision);

		const remountedHarness = createReconcilerHarness({
			actor: createActor(previous),
		});
		Effect.runSync(remountedHarness.reconciler.hydrateFx(transition(2)));
		expect(remountedHarness.actors.get(current.id)?.item.revision).toBe(current.revision);
	});
});
