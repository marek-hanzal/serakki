import assert from "node:assert/strict";
import { Effect } from "effect";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

/** Checks Drop against live identities whose revision or occupancy changed after observation. */
export const exerciseDropFx = ({
	player,
	view,
	readFn,
	spawnFn,
	moveFn,
	removeFn,
	expectOccupiedFn,
}: Session) =>
	Effect.sync(() => (space: number) => {
		const cellFn = (x: number) => ({
			space,
			position: {
				x,
				y: 0,
			},
		});
		const rowsFn = () => {
			const reply = readFn({
				op: "item.instances",
				payload: {
					space,
				},
			});
			assert.ok(reply.op === "item.instances");
			assert.deepEqual(reply.value.value.missingItemIds, []);
			return reply.value.value.instances;
		};
		const source = spawnFn(Uids.walker, cellFn(0));
		const original = spawnFn(Uids.target, cellFn(1));
		player.setSimpleModeFn(false);
		/* A round trip leaves the old coordinate valid for a semantic intent while the exact revision expires. */
		const away = player.directDropFn("exact", original, cellFn(2));
		assert.ok(away.kind === "move" && away.revision > original.revision);
		assert.equal(away.itemId, original.id);
		assert.deepEqual(away.previousLocation, original.location);
		assert.deepEqual(away.location, cellFn(2));
		moveFn(
			{
				...original,
				revision: away.revision,
				location: away.location,
			},
			original.location,
		);
		const beforeDirect = rowsFn();
		const context = view.contextFn();
		const returned = beforeDirect.find(({ itemId }) => itemId === original.id);
		assert.ok(returned && returned.revision > away.revision);
		assert.deepEqual(returned.location, original.location);
		assert.deepEqual(player.directDropFn("exact", original, original.location, original), {
			kind: "ignored",
			reason: "same-location",
			itemId: original.id,
			location: original.location,
		});
		assert.deepEqual(player.directDropFn("exact", original, away.location), {
			kind: "reject",
			reason: DropItemRejectedReason.StaleSource,
			itemId: original.id,
		});
		assert.deepEqual(player.directDropFn("exact", source, original.location, original), {
			kind: "reject",
			reason: DropItemRejectedReason.StaleTarget,
			itemId: source.id,
			targetItemId: original.id,
		});
		assert.deepEqual(rowsFn(), beforeDirect);
		assert.deepEqual(view.contextFn(), context);

		const direct = player.directDropFn("semantic", original, away.location);
		assert.ok(direct.kind === "move" && direct.revision > returned.revision);
		assert.equal(direct.itemId, original.id);
		assert.deepEqual(direct.previousLocation, original.location);
		assert.deepEqual(direct.location, away.location);
		assert.equal(view.readFn().view.interaction, null);
		const target = {
			...original,
			revision: direct.revision,
			location: direct.location,
		};
		assert.deepEqual(
			rowsFn(),
			beforeDirect.map((row) =>
				row.itemId === target.id
					? {
							...row,
							location: target.location,
							revision: target.revision,
						}
					: row,
			),
		);
		const gesture = player.holdFn(source);
		const preview = player.hoverFn(gesture, target.location, target);
		assert.deepEqual(preview.preview, {
			kind: "interaction",
		});
		assert.deepEqual(preview.assistance, {
			enabled: false,
			candidateItemIds: [],
		});

		removeFn(target);
		const replacement = spawnFn(target.itemUid, target.location);
		assert.ok(replacement.id > target.id);
		const decoy = spawnFn(Uids.ore, cellFn(1));
		player.setSimpleModeFn(true);
		const changed = view.readFn().view.interaction;
		assert.ok(changed?.state === "active" && changed.interactionId === gesture);
		assert.equal(changed.targetRevision, preview.targetRevision);
		assert.deepEqual(changed.preview, {
			kind: "reject",
		});
		assert.deepEqual(changed.assistance, {
			enabled: true,
			candidateItemIds: [
				replacement.id,
			],
		});
		player.setSimpleModeFn(false);
		const disabled = view.readFn().view.interaction;
		assert.ok(disabled?.state === "active" && disabled.interactionId === gesture);
		assert.deepEqual(disabled.assistance, preview.assistance);
		removeFn(decoy);

		const before = rowsFn();
		assert.deepEqual(
			before.map(({ itemId }) => itemId),
			[
				source.id,
				replacement.id,
			],
		);
		assert.deepEqual(player.dropFn(gesture, target.location, target), {
			kind: "reject",
			reason: DropItemRejectedReason.StaleTarget,
			itemId: source.id,
			targetItemId: target.id,
		});
		assert.deepEqual(rowsFn(), before);
		assert.deepEqual(player.dropFn(player.holdFn(source), source.location), {
			kind: "ignored",
			reason: "same-location",
			itemId: source.id,
			location: source.location,
		});
		assert.deepEqual(rowsFn(), before);

		const destination = cellFn(1);
		const moved = player.dropFn(player.holdFn(source), destination);
		assert.ok(moved.kind === "move" && moved.revision > source.revision);
		assert.deepEqual(moved, {
			kind: "move",
			itemId: source.id,
			revision: moved.revision,
			previousLocation: source.location,
			location: destination,
		});
		assert.deepEqual(
			rowsFn(),
			before.map((row) =>
				row.itemId === source.id
					? {
							...row,
							location: destination,
							revision: moved.revision,
						}
					: row,
			),
		);
		expectOccupiedFn(replacement.id, destination);
		const freedCell = spawnFn(Uids.ore, source.location);

		const approaching = {
			...source,
			location: destination,
			revision: moved.revision,
		};
		const contact = player.dropFn(player.holdFn(approaching), replacement.location, replacement);
		assert.deepEqual(contact, {
			kind: "interaction",
			interactionUid: Uids.merge,
			on: "apply",
			source: {
				itemId: source.id,
				previousRevision: moved.revision,
				previousLocation: destination,
				current: null,
			},
			target: {
				itemId: replacement.id,
				itemUid: replacement.itemUid,
				previousRevision: replacement.revision,
				previousLocation: replacement.location,
				current: null,
			},
		});
		const [witness, merged, extra] = rowsFn();
		assert.ok(
			witness &&
				merged &&
				!extra &&
				merged.itemUid === Uids.merged &&
				merged.itemId > replacement.id,
		);
		assert.equal(witness.itemId, freedCell.id);
		assert.deepEqual(witness.location, freedCell.location);
		assert.deepEqual(merged.location, replacement.location);
		expectOccupiedFn(freedCell.id, merged.location);
		removeFn(freedCell);
		removeFn({
			id: merged.itemId,
			itemUid: merged.itemUid,
			revision: merged.revision,
			location: merged.location,
		});
		assert.deepEqual(rowsFn(), []);
	});
