import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { approach, createRoutingFixtureFx } from "./MoveRouting.test/fixture";

const seed = [
	1,
	2,
	3,
	4,
] as const;
const unchangedFn = (f: Effect.Success<ReturnType<typeof createRoutingFixtureFx>>) => {
	const after = f.readCheckpointFn();
	expect(after.state.items).toEqual(f.initial.state.items);
	expect(after.random).toEqual(seed);
	expect(after.identityCursor).toBe(f.initial.identityCursor);
};

describe("targeted Move routing", () => {
	it("routes past a sealed nearer target to the row-first reachable one without drawing", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const f = yield* createRoutingFixtureFx({
							map: [
								"..def..",
								".c...g.",
								"b.....3",
								"a###...",
								"0#2#...",
								".###...",
								"......1",
								".......",
								".......",
							],
							items: [
								U.source,
								U.target,
								U.target,
								U.target,
							],
							outcome: [
								approach,
							],
						}),
						[source, , , upper] = f.ids;
					for (const mark of "abcdefg") {
						f.stepFn();
						expect(f.locationFn(source)).toEqual(f.markFn(mark));
						expect(f.countersFn()).toEqual([
							0,
							0,
							0,
							0,
						]);
					}
					expect(f.stepFn().events).toEqual([
						expect.objectContaining({
							type: "item:moved",
							itemId: source,
							location: f.markFn("3"),
						}),
						expect.objectContaining({
							type: "item:interacted",
							sourceItemId: source,
							targetItemId: upper,
							via: "move",
						}),
						expect.objectContaining({
							type: "counter:changed",
							itemId: source,
						}),
						expect.objectContaining({
							type: "counter:changed",
							itemId: upper,
						}),
					]);
					expect(f.locationFn(source)).toEqual(f.markFn("g"));
					expect(f.countersFn()).toEqual([
						1,
						0,
						0,
						1,
					]);
					expect(f.readCheckpointFn().random).toEqual(seed);
				}),
			),
		);
	});
	it("never cuts a diagonal corner past a blocked orthogonal cell", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const trapped = yield* createRoutingFixtureFx({
						map: [
							"0#...",
							"#....",
							".....",
							".....",
							"....1",
						],
						items: [
							U.source,
							U.target,
						],
						outcome: [
							approach,
						],
					});
					expect(trapped.stepFn().events).toEqual([]);
					unchangedFn(trapped);
					const f = yield* createRoutingFixtureFx({
							map: [
								"02",
								"#1",
							],
							items: [
								U.source,
								U.target,
								U.blocker,
							],
							outcome: [
								approach,
							],
						}),
						[source, target, blocker] = f.ids;
					expect(f.stepFn().events).toEqual([]);
					unchangedFn(f);
					const occupant = f.initial.state.items.find(({ id }) => id === blocker);
					if (occupant === undefined) throw new Error("Corner fixture lost its blocker.");
					expect(
						f.commandFn({
							op: "cheat.removeItem",
							payload: {
								origin: {
									kind: "tool",
								},
								item: {
									itemId: occupant.id,
									revision: occupant.revision,
								},
							},
						}).outcome.kind,
					).toBe("ok");
					f.stepFn();
					expect(f.locationFn(source)).toEqual(f.markFn("2"));
					expect(f.countersFn()).toEqual([
						0,
						0,
					]);
					expect(f.stepFn().events).toContainEqual(
						expect.objectContaining({
							type: "item:interacted",
							sourceItemId: source,
							targetItemId: target,
						}),
					);
					expect(f.locationFn(source)).toEqual(f.markFn("2"));
					expect(f.countersFn()).toEqual([
						1,
						1,
					]);
				}),
			),
		);
	});
	it("breaks equal target and first-step ties row-major and contacts by an ordered bump", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const f = yield* createRoutingFixtureFx({
							map: [
								".a2..",
								"0....",
								"..1..",
								".....",
								".....",
							],
							// The lower target is authored first, so only row-major order selects the upper one.
							items: [
								U.source,
								U.target,
								U.target,
							],
							outcome: [
								approach,
							],
						}),
						[source, lower, upper] = f.ids;
					f.stepFn();
					expect(f.locationFn(source)).toEqual(f.markFn("a"));
					expect(f.stepFn().events).toEqual([
						expect.objectContaining({
							type: "item:moved",
							itemId: source,
							previousLocation: f.markFn("a"),
							location: f.markFn("2"),
						}),
						expect.objectContaining({
							type: "item:interacted",
							sourceItemId: source,
							targetItemId: upper,
							on: "apply",
							via: "move",
						}),
						expect.objectContaining({
							type: "counter:changed",
							itemId: source,
						}),
						expect.objectContaining({
							type: "counter:changed",
							itemId: upper,
						}),
					]);
					const after = f.readCheckpointFn();
					expect(f.locationFn(source)).toEqual(f.markFn("a"));
					expect(after.state.items.find(({ id }) => id === lower)).toEqual(
						f.initial.state.items.find(({ id }) => id === lower),
					);
					expect(after.random).toEqual(seed);
				}),
			),
		);
	});
});
