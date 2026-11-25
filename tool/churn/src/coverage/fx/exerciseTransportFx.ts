import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { TransportProbe } from "../constant/TransportProbe";

/** A single advance settles two related Jobs while one courier crosses two Space boundaries. */
export const exerciseTransportFx = (session: Session, initial: CheckpointSchema.Type) =>
	Effect.sync(() => {
		const { currentSpace: home, previousSpace, timeOfDayMs } = initial.state;
		const archive = initial.state.spaces.find(({ id }) => id === previousSpace);
		assert.ok(archive?.creatingDef === Uids.archive && archive.activeDef === Uids.archiveLayout);
		assert.notEqual(archive.id, home);
		assert.deepEqual(initial.state.jobs, []);
		assert.ok(initial.state.spaces.every(({ creatingDef }) => creatingDef !== Uids.depotInventory));
		const cellFn = (space: number, x: number) => ({
			space,
			position: {
				x,
				y: 0,
			},
		});
		session.setTimeFn(0);
		const courier = session.spawnFn(Uids.courier, cellFn(home, 0));
		/* The earlier depot has the same definition but is outside the first step. */
		const otherDepot = session.spawnFn(Uids.depot, cellFn(home, 2));
		const depot = session.spawnFn(Uids.depot, cellFn(home, 1));
		const departing = session.startJobFn(courier.id, Uids.courierMove);
		const checkpoint = session.observeFn(false);
		const { simulationStep } = session.view.readFn();
		assert.equal(checkpoint.state.timeOfDayMs, 0);
		assert.deepEqual(checkpoint.state.spaces, initial.state.spaces);
		assert.deepEqual(checkpoint.state.items, [
			...initial.state.items,
			courier,
			otherDepot,
			depot,
		]);
		assert.deepEqual(checkpoint.state.jobs, [
			departing,
		]);
		assert.equal(checkpoint.identityCursor, departing.id);
		assert.deepEqual(courier.counters, {
			[Uids.courierSeal]: {
				value: 7,
				min: 0,
				max: 9,
			},
		});

		const settleFn = () => {
			const { identityCursor } = checkpoint;
			const publication = session.view.readFn();
			assert.equal(publication.simulationStep, simulationStep + TransportProbe.steps);
			assert.equal(publication.readSequence, checkpoint.sequence + 1);
			const settled = session.observeFn(false);
			assert.equal(settled.sequence, checkpoint.sequence + 1);
			assert.equal(settled.state.currentSpace, home);
			assert.equal(settled.state.previousSpace, archive.id);
			assert.equal(settled.state.timeOfDayMs, TransportProbe.deliveryWindow.min);
			assert.deepEqual(settled.state.jobs, []);
			assert.deepEqual(settled.random, checkpoint.random);
			/* Stamping the seal and applying contact revise the courier before creating the Inventory. */
			const inventory = {
				id: identityCursor + 3,
				ownerId: depot.id,
				creatingDef: Uids.depotInventory,
				activeDef: Uids.depotInventory,
			};
			const receiver = {
				...depot,
				revision: identityCursor + 4,
			};
			/* The entry revision and the ordered Job consume the two identities before delivery. */
			const cargo = {
				id: identityCursor + 7,
				revision: identityCursor + 8,
				itemUid: Uids.billet,
				location: cellFn(inventory.id, 0),
			};
			const returned = {
				...courier,
				revision: identityCursor + 9,
				location: cellFn(archive.id, 1),
				counters: {
					[Uids.courierSeal]: {
						value: 8,
						min: 0,
						max: 9,
					},
				},
			};
			assert.deepEqual(settled.state.spaces, [
				...checkpoint.state.spaces,
				inventory,
			]);
			assert.deepEqual(settled.state.items, [
				...initial.state.items,
				returned,
				otherDepot,
				receiver,
				cargo,
			]);
			assert.equal(settled.identityCursor, returned.revision);
			session.expectOccupiedFn(receiver.id, returned.location);
			session.expectOccupiedFn(returned.id, cargo.location);

			/* Cleanup uses the original cell while the player's view stays at Home. */
			session.moveFn(returned, courier.location);
			const homeAgain = session.observeFn(false).state.items.find(({ id }) => id === courier.id);
			assert.ok(homeAgain);
			session.removeFn(homeAgain);
			session.removeFn(otherDepot);
			session.removeFn(receiver);
			session.setTimeFn(timeOfDayMs);
			const clean = session.observeFn(false);
			assert.deepEqual(clean.state, initial.state);
			assert.deepEqual(clean.random, initial.random);
			return clean;
		};
		return {
			checkpoint,
			settleFn,
		};
	});
