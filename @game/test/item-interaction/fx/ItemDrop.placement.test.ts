// long-file: 273 lines; placement scenarios share the Board drop boundary for target admission and atomic move or swap.
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
	sequenceFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import {
	createDropFixtureFx,
	emptyLocation,
	exactReferenceFn,
	semanticReferenceFn,
} from "../support/dropItemFixture";

/** One committed drop on an observed Board, returning the published audio hints of that commit. */
const observedDropFx = (target: "empty" | "occupied") =>
	Effect.gen(function* () {
		const fixture = yield* createDropFixtureFx(),
			source = fixture.spawnFn(U.source, 0),
			occupant = target === "occupied" ? fixture.spawnFn(U.target, 1) : null;
		const previousBoard = fixture.observeBoardFn();
		const { result, reply } = fixture.dropFn({
			kind: "exact",
			source: exactReferenceFn(source),
			target: {
				kind: "slot",
				location: occupant?.location ?? emptyLocation(source.location.space),
				occupant: occupant && {
					itemId: occupant.id,
					revision: occupant.revision,
				},
			},
		});
		return {
			fixture,
			source,
			occupant,
			result,
			events: reply.events,
			audio: fixture.viewFn(previousBoard).hints.filter((hint) => hint.kind === "audio"),
		};
	});

describe("C++ drop move storage and swap", () => {
	it.effect("moves one exact source to an empty slot and returns explicit identities", () =>
		Effect.gen(function* () {
			const { fixture, source, result, events, audio } = yield* observedDropFx("empty");
			const location = emptyLocation(source.location.space);
			expect(result).toMatchObject({
				kind: "move",
				itemId: source.id,
				previousLocation: source.location,
				location,
			});
			expect(fixture.readCheckpointFn().state.items[0]?.location).toEqual(location);
			expect(audio).toEqual([
				expect.objectContaining({
					event: "item:placed",
				}),
			]);
			expect(events).toEqual([
				{
					type: "item:placed",
					itemId: source.id,
					itemUid: U.source,
					originItemId: source.id,
					previousLocation: source.location,
					location,
				},
			]);
		}),
	);
	it.effect(
		"swaps two non-interactionable occupied Board items and returns both actor identities",
		() =>
			Effect.gen(function* () {
				const { fixture, source, occupant, result, events, audio } =
					yield* observedDropFx("occupied");
				if (occupant === null) throw new Error("Expected the swap target.");
				expect(audio).toEqual([
					expect.objectContaining({
						event: "item:swapped",
					}),
				]);
				expect(events).toEqual([
					{
						type: "item:swapped",
						sourceItemId: source.id,
						sourceItemUid: U.source,
						targetItemId: occupant.id,
						targetItemUid: U.target,
						sourceLocation: source.location,
						targetLocation: occupant.location,
					},
				]);
				expect(result).toMatchObject({
					kind: "swap",
					source: {
						itemId: source.id,
						previousLocation: source.location,
						location: occupant.location,
					},
					target: {
						itemId: occupant.id,
						previousLocation: occupant.location,
						location: source.location,
					},
				});
				expect(
					fixture.readCheckpointFn().state.items.map(({ location }) => location),
				).toEqual([
					occupant.location,
					source.location,
				]);
			}),
	);
	it.effect("rejects a second public move into a slot the first one filled", () =>
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(),
				first = fixture.spawnFn(U.source, 0),
				second = fixture.spawnFn(U.target, 1, 1);
			const target = {
				kind: "slot" as const,
				location: emptyLocation(first.location.space),
				occupant: null,
			};
			expect(
				fixture.dropFn({
					kind: "exact",
					source: exactReferenceFn(first),
					target,
				}).result.kind,
			).toBe("move");
			expect(
				fixture.dropFn({
					kind: "exact",
					source: exactReferenceFn(second),
					target,
				}).result,
			).toEqual({
				kind: "reject",
				reason: "occupied",
				itemId: second.id,
			});
		}),
	);
});

it.effect(
	"rejects outside, masked and other-Space destinations in preview and commit without changing the Runtime",
	() =>
		Effect.gen(function* () {
			const config = createInteractionTestConfig({
				board: {
					width: 3,
					height: 2,
				},
				rule: {
					uid: 601,
					on: "apply",
					selector: {
						type: "item",
						itemUid: U.target,
					},
					dragged: sequenceFn({
						type: "remove",
					}),
				},
			});
			config.spaces[0]!.mask = [
				{
					x: 2,
					y: 1,
				},
			];
			config.start.initialSpaceUids = [
				U.home,
				U.remote,
			];
			const fixture = yield* createDropFixtureFx(config),
				source = fixture.spawnFn(U.source, 0),
				remote = fixture
					.readCheckpointFn()
					.state.spaces.find(({ creatingDef }) => creatingDef === U.remote)!.id,
				// A matching Apply rule must not reach across Spaces either.
				occupants = [
					fixture.spawnFn(U.blocker, 0, 0, remote),
					fixture.spawnFn(U.target, 1, 0, remote),
				];
			const home = source.location.space;
			const targets = [
				{
					space: home,
					position: {
						x: 3,
						y: 0,
					},
				},
				emptyLocation(home),
				emptyLocation(remote),
				...occupants.map(({ location }) => location),
			].map((location) => ({
				location,
				occupant: occupants.find((item) => item.location === location) ?? null,
			}));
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
			for (const [index, { location, occupant }] of targets.entries()) {
				fixture.controlFn("interaction.target", {
					interactionId: 1,
					targetRevision: index + 1,
					target: {
						kind: "slot",
						location,
						occupant: occupant && {
							itemId: occupant.id,
							itemUid: occupant.itemUid,
						},
					},
				});
				expect(fixture.viewFn().interaction, `preview ${index}`).toMatchObject({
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
			const before = fixture.readCheckpointFn(),
				live = before.state.items.find(({ id }) => id === source.id)!;
			for (const [index, { location, occupant }] of targets.entries())
				expect(
					fixture.dropFn({
						kind: "exact",
						source: exactReferenceFn(live),
						target: {
							kind: "slot",
							location,
							occupant: occupant && {
								itemId: occupant.id,
								revision: occupant.revision,
							},
						},
					}).result,
					`commit ${index}`,
				).toMatchObject({
					kind: "reject",
					reason: "invalid-target",
				});
			expect(fixture.readCheckpointFn()).toEqual(before);
		}),
);
