import { Effect } from "effect";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";

/** Reads the canonical world, transient holds included, through the Studio inspection query. */
export const inspectWorldFx = (execution: GameWorkerExecution) =>
	execution
		.executeFx(
			{
				op: "state.inspect",
				payload: {
					focus: {
						kind: "world",
					},
				},
			},
			{
				manual: true,
				ephemeral: true,
			},
			() => true,
		)
		.pipe(
			Effect.map((reply) => {
				if (reply.op !== "state.inspect" || reply.value.value.kind !== "world")
					throw new Error("World inspection returned a different reply.");
				return {
					sequence: reply.value.readSequence,
					state: reply.value.value.value,
				};
			}),
		);
