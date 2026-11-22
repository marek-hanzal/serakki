import { match } from "ts-pattern";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

/**
 * The one control classification that client and server both read. Control operations bypass the
 * ordinary request budget and queue, stay admissible while the client closes and never wait for a
 * projection frame.
 */
export const isGameWorkerControlFn = (op: GameWorkerProtocolSchema.Operation["op"]) =>
	match(op)
		.with(
			"session.open",
			"session.activate",
			"session.close",
			"session.fail",
			"request.cancel",
			"playback.set",
			"playback.setSpeed",
			"view.set",
			"interaction.cancel",
			() => true,
		)
		.otherwise(() => false);
