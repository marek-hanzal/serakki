import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { NavigationProbe } from "../constant/NavigationProbe";

/** Opens, resets and leaves an Archive through authored Jobs on successive Ticks. */
export const exerciseNavigationFx = (session: Session, initial: CheckpointSchema.Type) =>
	Effect.sync(() => {
		const { currentSpace: home, timeOfDayMs } = initial.state;
		assert.equal(initial.state.previousSpace, undefined);
		assert.ok(
			initial.state.spaces.every(
				({ creatingDef }) => creatingDef !== Uids.archive && creatingDef !== Uids.archiveLayout,
			),
		);
		const archivist = session.spawnFn(Uids.archivist, {
			space: home,
			position: {
				x: 0,
				y: 0,
			},
		});
		const materialFn = () => {
			const { board } = session.view.readFn().view;
			assert.ok(board && board.space === home);
			return board.actors.find(({ id }) => id === archivist.id)?.materialUid;
		};
		assert.equal(materialFn(), Uids.material);
		session.setTimeFn(NavigationProbe.window.min);
		const before = session.view.contextFn();
		assert.equal(materialFn(), Uids.archiveMaterial);
		assert.deepEqual(session.view.contextFn(), before);
		const job = session.startJobFn(archivist.id, Uids.archiveJob);
		const { identityCursor, population } = session.view.contextFn();
		assert.equal(identityCursor, job.id);
		assert.equal(population.jobs, 1);
		const archive = {
			id: identityCursor + 1,
			ownerId: 0,
			creatingDef: Uids.archive,
			activeDef: Uids.archiveLayout,
		};
		let beforeReturn: CheckpointSchema.Type | undefined;
		const startReturnFn = () => {
			const publication = session.view.readFn();
			assert.ok(publication.reset);
			assert.deepEqual(publication.liveCurrentSpaceChanged, {
				sequence: publication.readSequence,
				initialized: true,
			});
			assert.deepEqual(publication.view.board?.navigationNotice, {
				reason: "rebuilt",
				sequence: publication.readSequence,
				destinationSpaceUid: Uids.archiveLayout,
			});
			const settled = session.observeFn(true);
			assert.deepEqual(settled.state.spaces, [
				...initial.state.spaces,
				archive,
			]);
			assert.equal(settled.state.currentSpace, archive.id);
			assert.equal(settled.state.previousSpace, home);
			assert.equal(settled.identityCursor, identityCursor + 5);
			assert.deepEqual(settled.state.jobs, []);
			const [guide, extra] = settled.state.items.filter(
				({ location }) => location.space === archive.id,
			);
			assert.ok(guide && !extra);
			assert.deepEqual(guide, {
				id: identityCursor + 4,
				revision: identityCursor + 5,
				itemUid: Uids.archiveGuide,
				location: {
					space: archive.id,
					position: {
						x: 1,
						y: 0,
					},
				},
			});
			assert.deepEqual(settled.state.items, [
				...initial.state.items,
				guide,
			]);
			const returnJob = session.player.startJobFn(guide, Uids.returnJob);
			assert.equal(returnJob.ownerItemId, guide.id);
			assert.equal(returnJob.productionUid, Uids.returnJob);
			const armed = session.observeFn(false);
			assert.deepEqual(armed.state.jobs, [
				returnJob,
			]);
			beforeReturn = armed;
			return armed;
		};
		const settleFn = () => {
			assert.ok(beforeReturn);
			const publication = session.view.readFn();
			assert.ok(publication.reset);
			assert.deepEqual(publication.liveCurrentSpaceChanged, {
				sequence: publication.readSequence,
			});
			assert.equal(publication.view.board?.space, home);
			assert.equal(publication.view.board.navigationNotice, null);
			const settled = session.observeFn(true);
			assert.equal(settled.state.currentSpace, home);
			assert.equal(settled.state.previousSpace, archive.id);
			assert.deepEqual(settled.state.spaces, beforeReturn.state.spaces);
			assert.deepEqual(settled.state.items, initial.state.items);
			assert.deepEqual(settled.state.jobs, []);
			assert.equal(settled.identityCursor, beforeReturn.identityCursor);
			session.setTimeFn(timeOfDayMs);
			const checkpoint = session.observeFn();
			assert.equal(checkpoint.state.currentSpace, home);
			assert.equal(checkpoint.state.previousSpace, archive.id);
			assert.deepEqual(checkpoint.state.items, initial.state.items);
			assert.deepEqual(checkpoint.state.spaces, settled.state.spaces);
			return checkpoint;
		};
		return {
			startReturnFn,
			settleFn,
		};
	});
