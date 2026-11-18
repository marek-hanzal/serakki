import { Context } from "effect";
import { createBrowserGameWorkerTransportFx } from "~/game-worker/fx/createBrowserGameWorkerTransportFx";
import type { GameWorkerTransport } from "~/game-worker/type/GameWorkerTransport";

/** Electron binds its native utility owner; the ordinary web host explicitly owns the browser engine. */
export const GameWorkerTransportFx = Context.Reference<GameWorkerTransport.FactoryFx>(
	"GameWorkerTransportFx",
	{
		defaultValue: () => createBrowserGameWorkerTransportFx,
	},
);
