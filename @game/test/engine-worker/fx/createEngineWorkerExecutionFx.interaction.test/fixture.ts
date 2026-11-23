import { Effect } from "effect";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTestEngineExecutionFx } from "~test/engine-worker/support/createTestEngineExecutionFx";
import { createSessionOpenFn } from "~test/engine-worker/support/createSessionFixtureFx";
import { inspectWorldFx } from "~test/engine-worker/support/inspectWorldFx";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

export const fixtureFx = Effect.fn(function* (
	source: GameConfigSchema.Type = createJobTestConfig(),
	simpleMode = false,
) {
	const config = structuredClone(source),
		home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Worker interaction fixture lost its source Board.");
	home.board.unshift({
		itemUid: U.water,
		x: 0,
		y: 0,
	});
	const open = createSessionOpenFn(config);
	const execution = yield* createTestEngineExecutionFx({
		open: {
			...open,
			preferences: {
				...open.preferences,
				simpleMode,
			},
		},
		isSavingEnabledFn: () => false,
		writeSaveFx: () => Effect.die(new Error("Interaction fixture must not save.")),
	});
	execution.setSelectionFn({
		viewRevision: 1,
		boardObservationRevision: 1,
		detail: null,
	});
	const commandFx = (operation: GameWorkerExecution.Operation) =>
		execution.executeFx(
			operation,
			{
				manual: true,
				ephemeral: true,
			},
			() => true,
		);
	const inspectFx = inspectWorldFx(execution);
	const initial = yield* inspectFx;
	const sourceItem = initial.state.items.find(
		({ itemUid, location }) => itemUid === U.water && location.position.x === 0,
	);
	if (sourceItem === undefined) throw new Error("Worker interaction fixture lost its source.");
	const sourceFx = inspectFx.pipe(
		Effect.map(({ state }) => {
			const item = state.items.find(({ itemUid }) => itemUid === U.water);
			if (item === undefined) throw new Error("Worker interaction source is absent.");
			return {
				itemId: item.id,
				itemUid: item.itemUid,
				location: item.location,
			};
		}),
	);
	const beginFx = Effect.fn(function* (
		interactionId: number,
		supplied?: Extract<
			GameWorkerProtocolSchema.Operation,
			{
				op: "interaction.start";
			}
		>["payload"]["source"],
	) {
		const reply = yield* commandFx({
			op: "interaction.start",
			payload: {
				interactionId,
				origin: {
					kind: "tool",
				},
				source: supplied ?? (yield* sourceFx),
			},
		});
		if (reply.op !== "interaction.start")
			throw new Error("Worker interaction returned a different operation.");
		return reply.value.accepted;
	});
	const executeFx = Effect.fn(function* (
		payload: Extract<
			GameWorkerProtocolSchema.Operation,
			{
				op: "interaction.execute";
			}
		>["payload"],
	) {
		const reply = yield* commandFx({
			op: "interaction.execute",
			payload,
		});
		if (reply.op !== "interaction.execute")
			throw new Error("Worker interaction returned a different operation.");
		return reply.value;
	});
	const cancelFx = (interactionId: number) =>
		commandFx({
			op: "interaction.cancel",
			payload: {
				interactionId,
			},
		});
	const viewFx = execution
		.readProjectionFx(null)
		.pipe(Effect.map((projection) => projection?.view.interaction ?? null));
	const locationFn = (x: number, space = sourceItem.location.space) => ({
		space,
		position: {
			x,
			y: 0,
		},
	});
	return {
		execution,
		commandFx,
		inspectFx,
		initial,
		sourceItem,
		sourceFx,
		beginFx,
		executeFx,
		cancelFx,
		viewFx,
		locationFn,
	};
});
