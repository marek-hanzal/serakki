import { Context, Effect } from "effect";
import type { GameWorkerTransport } from "~/game-worker/type/GameWorkerTransport";

/** Electron binds its native engine process; the ordinary web host explicitly owns the browser engine. */
export const GameWorkerTransportFx = Context.Reference<GameWorkerTransport.FactoryFx>(
	"GameWorkerTransportFx",
	{
		defaultValue: () => () =>
			Effect.die(new Error("A Game Worker transport must be selected by the host.")),
	},
);
