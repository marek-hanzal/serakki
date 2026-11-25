import assert from "node:assert/strict";
import { Effect } from "effect";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { drawFn } from "../../random/fn/drawFn";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { RoutingProbe } from "../constant/RoutingProbe";

/** A visible Recipe dispatches across Boards on the same Tick as directed and untargeted Moves. */
export const exerciseRoutingFx = (session: Session, initial: CheckpointSchema.Type) =>
	Effect.sync(() => {
		const boardFn = (uid: number) => {
			const board = initial.state.spaces.find(({ creatingDef }) => creatingDef === uid);
			assert.ok(board && board.id !== initial.state.currentSpace);
			assert.ok(initial.state.items.every(({ location }) => location.space !== board.id));
			return board;
		};
		const path = boardFn(Uids.reachBoard);
		const lane = boardFn(Uids.maskedLane);
		const closed = boardFn(Uids.intervalBoard);
		const cellFn = (space: number, x: number, y = 0) => ({
			space,
			position: {
				x,
				y,
			},
		});

		const runner = session.spawnFn(Uids.routeRunner, cellFn(path.id, 2, 2));
		session.spawnFn(Uids.billet, cellFn(path.id, 0, 2));
		session.spawnFn(Uids.billet, cellFn(path.id, 3, 1));
		/* The obstruction blocks the direct diagonal. The queue discovers the later row first. */
		session.spawnFn(Uids.ore, cellFn(path.id, 2, 1));
		const wanderer = session.spawnFn(Uids.routeRunner, cellFn(lane.id, 1));
		const trapped = session.spawnFn(Uids.routeRunner, cellFn(closed.id, 0));
		session.spawnFn(Uids.ore, cellFn(closed.id, 1));
		const route = session.startJobFn(runner.id, Uids.routeJob);
		const wander = session.startJobFn(wanderer.id, Uids.wanderJob);
		const wait = session.startJobFn(trapped.id, Uids.wanderJob);
		const placer = session.spawnFn(Uids.routeRunner, cellFn(initial.state.currentSpace, 0));
		const shownFn = () => {
			const reply = session.readFn({
				op: "production.status",
				payload: {
					ownerItemId: placer.id,
				},
			});
			assert.ok(reply.op === "production.status");
			assert.deepEqual(reply.value.value.jobs, []);
			const line = reply.value.value.lines.find(
				({ productionUid }) => productionUid === Uids.positionJob,
			);
			assert.ok(line);
			return line.shown;
		};
		assert.equal(shownFn(), false);
		const hidden = session.view.contextFn();
		assert.throws(() => session.player.startJobFn(placer, Uids.positionJob), {
			message: JSON.stringify([
				EngineErrorCode.ControlUnavailable,
				[
					Skb3.FailureField.itemId,
					placer.id,
				],
				[
					Skb3.FailureField.productionUid,
					Uids.positionJob,
				],
			]),
		});
		assert.deepEqual(session.view.contextFn(), hidden);
		session.setTimeFn(RoutingProbe.window.min);
		assert.equal(shownFn(), true);
		const dispatch = session.player.startJobFn(placer, Uids.positionJob);
		const checkpoint = session.observeFn(false);
		assert.deepEqual(checkpoint.random, initial.random);
		assert.deepEqual(checkpoint.state.jobs, [
			route,
			wander,
			wait,
			dispatch,
		]);
		const output = {
			id: checkpoint.identityCursor + 3,
			revision: checkpoint.identityCursor + 4,
			itemUid: Uids.billet,
			location: cellFn(lane.id, 3),
		};
		const draw = drawFn(checkpoint.random, 2);
		const wanderLocation = cellFn(lane.id, draw.ticket === 0 ? 0 : 2);
		const moves = new Map([
			[
				runner.id,
				{
					location: cellFn(path.id, 3, 2),
					revision: checkpoint.identityCursor + 1,
				},
			],
			[
				wanderer.id,
				{
					location: wanderLocation,
					revision: checkpoint.identityCursor + 2,
				},
			],
		]);
		const settleFn = () => {
			const moved = session.observeFn(false);
			assert.deepEqual(moved.state.jobs, [
				{
					...wait,
					remainingMs: 0,
				},
			]);
			assert.deepEqual(moved.random, draw.random);
			assert.equal(moved.identityCursor, output.revision);
			assert.deepEqual(moved.state.items, [
				...checkpoint.state.items.map((item) => ({
					...item,
					...moves.get(item.id),
				})),
				output,
			]);
			const layout = session.readFn({
				op: "board.layout",
				payload: {
					space: lane.id,
				},
			});
			assert.ok(layout.op === "board.layout");
			assert.deepEqual(layout.value.value, {
				kind: "ready",
				space: lane.id,
				spaceUid: Uids.maskedLane,
				current: false,
				width: RoutingProbe.space.width,
				height: RoutingProbe.space.height,
				mask: RoutingProbe.space.mask,
				items: [
					{
						itemId: wanderer.id,
						itemUid: wanderer.itemUid,
						title: "Stock runner",
						position: wanderLocation.position,
					},
					{
						itemId: output.id,
						itemUid: output.itemUid,
						title: "Billet",
						position: output.location.position,
					},
				],
			});
			for (const board of [
				path,
				lane,
				closed,
			])
				session.resetFn(board);
			session.removeFn(placer);
			session.setTimeFn(initial.state.timeOfDayMs);
			const clean = session.observeFn(false);
			assert.deepEqual(clean.state.items, initial.state.items);
			assert.deepEqual(clean.state.spaces, initial.state.spaces);
			assert.deepEqual(clean.state.jobs, []);
			assert.equal(clean.state.currentSpace, initial.state.currentSpace);
			assert.equal(clean.state.previousSpace, initial.state.previousSpace);
			assert.deepEqual(clean.random, moved.random);
			return clean;
		};
		return {
			checkpoint,
			settleFn,
		};
	});
