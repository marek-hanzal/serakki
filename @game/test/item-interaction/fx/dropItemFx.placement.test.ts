// long-file: 340 lines; placement scenarios share the Board drop boundary for target admission and atomic move or swap.
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import {
	createDropFixtureFx,
	exactReferenceFn,
	semanticReferenceFn,
} from "../support/dropItemFixture";
import { config, DropItemTestUids as U, emptyLocation } from "../support/dropItemTestConfig";

describe("C++ drop move storage and swap", () => {
	it("moves one exact source to an empty slot and returns explicit identities", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(),
						source = fixture.spawnFn(U.water, 0);
					const previousBoard = fixture.observeBoardFn();
					const { result, reply } = fixture.dropFn({
						kind: "exact",
						source: exactReferenceFn(source),
						target: {
							kind: "slot",
							location: emptyLocation(source.location.space),
							occupant: null,
						},
					});
					expect(result).toMatchObject({
						kind: "move",
						itemId: source.id,
						previousLocation: source.location,
						location: emptyLocation(source.location.space),
					});
					expect(fixture.readCheckpointFn().state.items[0]?.location).toEqual(
						emptyLocation(source.location.space),
					);
					expect(
						fixture.viewFn(previousBoard).hints.filter((hint) => hint.kind === "audio"),
					).toEqual([
						expect.objectContaining({
							kind: "audio",
							event: "item:placed",
						}),
					]);
					expect(reply.events).toEqual([
						{
							type: "item:placed",
							itemId: source.id,
							itemUid: U.water,
							originItemId: source.id,
							previousLocation: source.location,
							location: emptyLocation(source.location.space),
						},
					]);
				}),
			),
		);
	});
	it("serializes competing public moves into one empty slot", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(),
						first = fixture.spawnFn(U.water, 0),
						second = fixture.spawnFn(U.stone, 1, 1);
					const target = {
						kind: "slot" as const,
						location: emptyLocation(first.location.space),
						occupant: null,
					};
					const attempts = yield* Effect.all(
						[
							first,
							second,
						].map((source) =>
							Effect.sync(
								() =>
									fixture.dropFn({
										kind: "exact",
										source: exactReferenceFn(source),
										target,
									}).result,
							),
						),
						{
							concurrency: "unbounded",
						},
					);
					expect(attempts.filter(({ kind }) => kind === "move")).toHaveLength(1);
					expect(attempts).toContainEqual({
						kind: "reject",
						reason: "occupied",
						itemId: second.id,
					});
					expect(
						fixture
							.readCheckpointFn()
							.state.items.filter(
								({ location }) =>
									location.position.x === target.location.position.x &&
									location.position.y === target.location.position.y,
							),
					).toHaveLength(1);
				}),
			),
		);
	});
	it("swaps two non-interactionable occupied Board items and returns both actor identities", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(),
						source = fixture.spawnFn(U.water, 0),
						target = fixture.spawnFn(U.stone, 1);
					const previousBoard = fixture.observeBoardFn();
					const { result, reply } = fixture.dropFn({
						kind: "exact",
						source: exactReferenceFn(source),
						target: {
							kind: "slot",
							location: target.location,
							occupant: {
								itemId: target.id,
								revision: target.revision,
							},
						},
					});
					expect(
						fixture.viewFn(previousBoard).hints.filter((hint) => hint.kind === "audio"),
					).toEqual([
						expect.objectContaining({
							kind: "audio",
							event: "item:swapped",
						}),
					]);
					expect(reply.events).toEqual([
						{
							type: "item:swapped",
							sourceItemId: source.id,
							sourceItemUid: U.water,
							targetItemId: target.id,
							targetItemUid: U.stone,
							sourceLocation: source.location,
							targetLocation: target.location,
						},
					]);
					expect(result).toMatchObject({
						kind: "swap",
						source: {
							itemId: source.id,
							previousLocation: source.location,
							location: target.location,
						},
						target: {
							itemId: target.id,
							previousLocation: target.location,
							location: source.location,
						},
					});
					expect(
						fixture.readCheckpointFn().state.items.map(({ location }) => location),
					).toEqual([
						target.location,
						source.location,
					]);
				}),
			),
		);
	});
});

it("rejects outside and masked destinations in preview and commit without changing the Runtime", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const authored = structuredClone(config);
				authored.spaces[0]!.mask = [
					{
						x: 2,
						y: 1,
					},
				];
				const fixture = yield* createDropFixtureFx(authored),
					source = fixture.spawnFn(U.water, 0);
				expect(
					fixture.resultFn(
						fixture.commandFn({
							op: "ui.interaction.start",
							payload: {
								interactionId: 1,
								origin: {
									kind: "tool",
								},
								source: semanticReferenceFn(source),
							},
						}),
					),
				).toBe(true);
				const held = fixture.readCheckpointFn();
				for (const [index, position] of [
					{
						x: 3,
						y: 0,
					},
					{
						x: 2,
						y: 1,
					},
				].entries()) {
					const target = {
						kind: "slot" as const,
						location: {
							space: source.location.space,
							position,
						},
						occupant: null,
					};
					fixture.controlFn("interaction.target", {
						interactionId: 1,
						targetRevision: index + 1,
						target,
					});
					expect(fixture.viewFn().interaction).toMatchObject({
						preview: {
							kind: "reject",
						},
					});
					expect(fixture.readCheckpointFn()).toEqual(held);
				}
				fixture.resultFn(
					fixture.commandFn({
						op: "ui.interaction.cancel",
						payload: {
							interactionId: 1,
						},
					}),
				);
				const before = fixture.readCheckpointFn();
				for (const position of [
					{
						x: 3,
						y: 0,
					},
					{
						x: 2,
						y: 1,
					},
				]) {
					const { result } = fixture.dropFn({
						kind: "exact",
						source: exactReferenceFn(source),
						target: {
							kind: "slot",
							location: {
								space: source.location.space,
								position,
							},
							occupant: null,
						},
					});
					expect(result).toMatchObject({
						kind: "reject",
						reason: "invalid-target",
					});
				}
				expect(fixture.readCheckpointFn()).toEqual(before);
			}),
		),
	);
});
it("rejects an empty target in another space in both preview and commit", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const authored = structuredClone(config);
				authored.start.initialSpaceUids = [
					U.home,
					U.remote,
				];
				const fixture = yield* createDropFixtureFx(authored),
					source = fixture.spawnFn(U.water, 0);
				const remote = fixture
					.readCheckpointFn()
					.state.spaces.find(({ creatingDef }) => creatingDef === U.remote)!;
				const target = {
					kind: "slot" as const,
					location: emptyLocation(remote.id),
					occupant: null,
				};
				expect(
					fixture.resultFn(
						fixture.commandFn({
							op: "ui.interaction.start",
							payload: {
								interactionId: 1,
								origin: {
									kind: "tool",
								},
								source: semanticReferenceFn(source),
							},
						}),
					),
				).toBe(true);
				const held = fixture.readCheckpointFn();
				fixture.controlFn("interaction.target", {
					interactionId: 1,
					targetRevision: 1,
					target,
				});
				expect(fixture.viewFn().interaction).toMatchObject({
					preview: {
						kind: "reject",
					},
				});
				expect(fixture.readCheckpointFn()).toEqual(held);
				fixture.resultFn(
					fixture.commandFn({
						op: "ui.interaction.cancel",
						payload: {
							interactionId: 1,
						},
					}),
				);
				const before = fixture.readCheckpointFn(),
					live = before.state.items.find(({ id }) => id === source.id)!;
				expect(
					fixture.dropFn({
						kind: "exact",
						source: exactReferenceFn(live),
						target,
					}).result,
				).toMatchObject({
					kind: "reject",
					reason: "invalid-target",
				});
				expect(fixture.readCheckpointFn()).toEqual(before);
			}),
		),
	);
});
