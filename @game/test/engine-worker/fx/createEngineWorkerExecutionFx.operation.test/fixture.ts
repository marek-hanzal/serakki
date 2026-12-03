import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
import { Effect } from "effect";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	createSessionFixtureFx,
	createSessionOpenFn,
} from "~test/engine-worker/support/createSessionFixtureFx";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import { readGameWorkerOriginErrorFn } from "~/game-worker/fn/readGameWorkerOriginErrorFn";

export const hidden = 104,
	disabled = 105;
export const configFn = () => {
	const config = createJobTestConfig();
	const owner = config.items[U.forge];
	const original = owner.production?.lines[0];
	if (original === undefined) throw new Error("Missing authored Line.");
	owner.production = {
		lines: [
			{
				...original,
				input: [],
				runWhile: undefined,
				runtimeMs: 1000,
			},
			{
				...original,
				uid: hidden,
				input: [],
				runWhile: undefined,
				visible: 1003,
				runtimeMs: 1000,
			},
			{
				...original,
				uid: disabled,
				input: [],
				runWhile: 1003,
				runtimeMs: 1000,
			},
		],
	};
	config.spaces[0]!.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
	];
	return withTestSpaceEntrancesFn(config, [
		U.remote,
	]);
};
export const fixtureFx = (config = configFn()) =>
	Effect.gen(function* () {
		const fixture = yield* createSessionFixtureFx({
			open: createSessionOpenFn(config),
		});
		const initial = yield* fixture.inspectFx;
		const owner = initial.state.items.find(({ itemUid }) => itemUid === U.forge);
		const remote = initial.state.spaces.find(({ creatingDef }) => creatingDef === U.remote);
		if (owner === undefined || remote === undefined) throw new Error("Missing authored world.");
		fixture.execution.setSelectionFn({
			viewRevision: 1,
			boardObservationRevision: 1,
			detail: {
				watchId: 9,
				target: {
					kind: "instance",
					itemId: owner.id,
				},
			},
		});
		const ownerIdentity = {
			itemUid: owner.itemUid,
			location: owner.location,
		};
		// Origin admission occurs when the intent enters the host. The deferred engine
		// operation independently rechecks its exact live owner and control when executed.
		const requestFx = (operation: GameWorkerExecution.Operation, manual = true) => {
			const context = fixture.execution.readSnapshotFn();
			const error = readGameWorkerOriginErrorFn({
				operation,
				context: {
					boardEpoch: context.boardEpoch,
					currentSpace: context.session.currentSpace,
					detailWatchId: context.detail.watchId,
					detailOwnerItemId: context.detail.ownerItemId,
				},
			});
			return error === null
				? fixture.execution.executeFx(
						operation,
						{
							manual,
							ephemeral: true,
						},
						() => true,
					)
				: Effect.fail(error);
		};
		const start = (productionUid: number = U.line) => ({
			op: "production.start" as const,
			payload: {
				origin: {
					kind: "tool" as const,
				},
				ownerItemId: owner.id,
				productionUid,
			},
		});
		const detail = {
			kind: "detail" as const,
			watchId: 9,
		};
		return {
			...fixture,
			owner,
			ownerIdentity,
			remote,
			requestFx,
			start,
			detail,
		};
	});
