import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createDropFixtureFx, semanticReferenceFn } from "../support/dropItemFixture";

describe("C++ Item owner lifecycle", () => {
	it("removes busy owners through exact and semantic cheats without refunds or completion", async () => {
		for (const kind of [
			"exact",
			"semantic",
		]) {
			const config = createJobTestConfig();
			config.items[U.forge].production!.lines[0]!.outcome = {
				type: "sequence",
				outcome: [
					{
						type: "item",
						subject: "item",
						itemUid: U.water,
						placement: "drop",
						quantity: {
							min: 1,
							max: 1,
						},
					},
				],
			};
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const fixture = yield* createDropFixtureFx(config),
							owner = fixture.spawnFn(U.forge, 0);
						for (let i = 0; i < 6; i++)
							fixture.spawnFn(U.water, 1 + (i % 3), Math.floor(i / 3));
						fixture.spawnFn(U.tool, 4, 1);
						fixture.spawnFn(U.tool, 0, 1);
						fixture.resultFn(
							fixture.commandFn({
								op: "production.start",
								payload: {
									ownerItemId: owner.id,
									productionUid: U.line,
									origin: {
										kind: "tool",
									},
								},
							}),
						);
						const before = fixture.readCheckpointFn();
						expect(before.state.jobs).toHaveLength(1);
						expect(
							before.state.items.filter(({ itemUid }) => itemUid === U.water),
						).toHaveLength(3);
						const reply =
							kind === "exact"
								? fixture.commandFn({
										op: "cheat.removeItem",
										payload: {
											origin: {
												kind: "tool",
											},
											item: {
												itemId: owner.id,
												revision: owner.revision,
											},
										},
									})
								: fixture.commandFn({
										op: "ui.cheat.removeItem",
										payload: {
											origin: {
												kind: "board",
												boardEpoch: 0,
											},
											item: semanticReferenceFn(owner),
										},
									});
						fixture.resultFn(reply);
						const after = fixture.readCheckpointFn();
						expect(after.state.jobs).toEqual([]);
						expect(after.state.items.some(({ id }) => id === owner.id)).toBe(false);
						for (const uid of [
							U.water,
							U.tool,
						])
							expect(
								after.state.items.filter(({ itemUid }) => itemUid === uid),
							).toEqual(before.state.items.filter(({ itemUid }) => itemUid === uid));
						expect(
							reply.events.filter(
								(event) => Reflect.get(Object(event), "type") === "job:aborted",
							),
						).toEqual([
							expect.objectContaining({
								ownerItemId: owner.id,
								reason: "owner-removed",
							}),
						]);
						expect(
							reply.events.some(
								(event) => Reflect.get(Object(event), "type") === "job:completed",
							),
						).toBe(false);
						fixture.resultFn(
							fixture.commandFn({
								op: "simulation.advance",
								payload: {
									steps: 20,
								},
							}),
						);
						expect(fixture.readCheckpointFn().state.items).toEqual(after.state.items);
					}),
				),
			);
		}
	});
	it("atomically removes one idle owner without relocating independent Board peers", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(createJobTestConfig()),
						owner = fixture.spawnFn(U.forge, 0);
					for (let x = 1; x <= 3; x++) fixture.spawnFn(U.water, x);
					fixture.spawnFn(U.tool, 4);
					const before = fixture.readCheckpointFn();
					const reply = fixture.commandFn({
						op: "cheat.removeItem",
						payload: {
							origin: {
								kind: "tool",
							},
							item: {
								itemId: owner.id,
								revision: owner.revision,
							},
						},
					});
					fixture.resultFn(reply);
					const after = fixture.readCheckpointFn();
					expect(reply.events[0]).toEqual({
						type: "item:disappeared",
						space: owner.location.space,
						itemId: owner.id,
						itemUid: U.forge,
						location: owner.location,
					});
					expect(reply.events.slice(1).length).toBeGreaterThan(0);
					expect(
						reply.events
							.slice(1)
							.some(
								(event) =>
									Reflect.get(Object(event), "type") === "item:disappeared",
							),
					).toBe(false);
					expect(after.state.items).toEqual(
						before.state.items.filter(({ id }) => id !== owner.id),
					);
				}),
			),
		);
	});
	it("serializes concurrent public cheat removals of one identity", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(createJobTestConfig()),
						item = fixture.spawnFn(U.water, 0);
					const attempts = yield* Effect.all(
						[
							0,
							1,
						].map(() =>
							Effect.sync(() =>
								fixture.commandFn({
									op: "cheat.removeItem",
									payload: {
										origin: {
											kind: "tool",
										},
										item: {
											itemId: item.id,
											revision: item.revision,
										},
									},
								}),
							),
						),
						{
							concurrency: "unbounded",
						},
					);
					expect(attempts.filter(({ outcome }) => outcome.kind === "ok")).toHaveLength(1);
					expect(attempts.filter(({ outcome }) => outcome.kind === "error")).toHaveLength(
						1,
					);
					expect(
						fixture.readCheckpointFn().state.items.some(({ id }) => id === item.id),
					).toBe(false);
				}),
			),
		);
	});
});
