import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { drawFn } from "../../random/fn/drawFn";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { ContactRoll } from "../constant/ContactRoll";
import { HasCounterProbe } from "../constant/HasCounterProbe";

type Checkpoint = CheckpointSchema.Type;
type Space = Checkpoint["state"]["spaces"][number];

// In the five-cell lane, Drop fills the nearest free cells to the receiver at x3, left first on ties.
const dropColumns = [
	2,
	4,
	1,
	0,
];

/** Only the multi-set receiver draws a choice, then its accepted rolls spend the next three words. */
const expectedRollFn = (initial: Checkpoint["random"]) => {
	const [first, second] = ContactRoll.replacements;
	const choice = drawFn(initial, first.weight + second.weight);
	const replacement = choice.ticket < first.weight ? first.itemUid : second.itemUid;
	const { min, max } = ContactRoll.quantity.range;
	const before = drawFn(choice.random, 100);
	const quantity = drawFn(before.random, max - min + 1);
	const after = drawFn(quantity.random, 100);
	const count = min + quantity.ticket;
	const cargo: number[] = [];
	if (before.ticket < ContactRoll.chance) cargo.push(ContactRoll.beforeItemUid);
	for (let copy = 0; copy < count; copy++) cargo.push(ContactRoll.quantity.itemUid);
	if (after.ticket < ContactRoll.chance) cargo.push(ContactRoll.afterItemUid);
	const placements = cargo.map((itemUid, index) => ({
		itemUid,
		position: {
			x: dropColumns[index],
			y: 0,
		},
	}));
	placements.push({
		itemUid: replacement,
		position: {
			x: 3,
			y: 0,
		},
	});
	return {
		replacement,
		placements: placements.sort((left, right) => left.position.x - right.position.x),
		random: after.random,
	};
};

/** Uses the otherwise empty outbox and clears the reset Board before the later reach checks. */
export const exerciseSpaceContactFx = (session: Session) =>
	Effect.sync(() => {
		let contact:
			| {
					board: Space;
					walkerId: number;
					random: Checkpoint["random"];
			  }
			| undefined;
		return {
			seedFn: ({ state: { spaces, items, currentSpace }, random }: Checkpoint) => {
				assert.equal(contact, undefined);
				const outbox = spaces.find(({ creatingDef }) => creatingDef === Uids.outbox);
				const board = spaces.find(({ creatingDef }) => creatingDef === Uids.reachBoard);
				assert.ok(outbox && outbox.id !== currentSpace);
				assert.ok(board && board.id !== currentSpace && board.activeDef === Uids.reachBoard);
				assert.ok(
					items.every(
						({ location }) => location.space !== outbox.id && location.space !== board.id,
					),
				);
				const walker = session.spawnFn(Uids.spaceContactWalker, {
					space: outbox.id,
					position: {
						x: 0,
						y: 0,
					},
				});
				assert.equal(walker.counters?.[HasCounterProbe.contact.walker]?.value, 0);
				assert.equal(walker.counters?.[HasCounterProbe.contact.receiver], undefined);
				contact = {
					board,
					walkerId: walker.id,
					random,
				};
			},
			verifyFn: ({ state: { spaces, items, currentPlaylistUid }, random }: Checkpoint) => {
				assert.ok(contact);
				const { board, walkerId } = contact;
				const reset = spaces.find(({ id }) => id === board.id);
				assert.ok(
					reset?.creatingDef === Uids.reachBoard && reset.activeDef === Uids.spaceContactLayout,
					"The contact must commit the new layout on the original Space instance.",
				);
				assert.ok(items.every(({ id }) => id !== walkerId));
				const occupants = items.filter(({ location }) => location.space === board.id);
				const expected = expectedRollFn(contact.random);
				const replacement = occupants.find(({ itemUid }) => itemUid === expected.replacement);
				assert.ok(
					replacement && replacement.id > walkerId,
					"Apply must replace the receiver with the Item from the drawn eligible set.",
				);
				assert.deepEqual(replacement.counters, {
					[HasCounterProbe.contact.walker]: {
						value: 4,
						min: 1,
						max: 6,
					},
					[HasCounterProbe.contact.receiver]: {
						value: -1,
						min: -7,
						max: 9,
					},
				});
				assert.equal(currentPlaylistUid, Uids.workshopPlaylist);
				assert.deepEqual(
					random,
					expected.random,
					"The contact must spend one weighted draw followed by three roll draws.",
				);
				const placements = occupants.map(({ itemUid, location }) => ({
					itemUid,
					position: location.position,
				}));
				assert.deepEqual(
					placements.sort((left, right) => left.position.x - right.position.x),
					expected.placements,
					"Cargo must follow the rolls in authored order and fill cells around the receiver.",
				);
			},
			clearFn: () => {
				assert.ok(contact);
				session.resetFn(contact.board);
				contact = undefined;
			},
		};
	});
