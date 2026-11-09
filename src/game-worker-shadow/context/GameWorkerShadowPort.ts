import { Context } from "effect";

export const GameWorkerShadowPort = Context.Reference<((worker: Worker) => void) | undefined>(
	"GameWorkerShadowPort",
	{
		defaultValue: () => undefined,
	},
);
