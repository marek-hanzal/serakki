import { Effect } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";

/** Reads main's awake clock before every wake, independent of delayed renderer power events. */
export const createElectronTickClockFx = Effect.fn("createElectronTickClockFx")(
	(readApiFn: () => Pick<SerakkiElectronApi.Api["lifecycle"], "readTickTimeFn">) =>
		Effect.succeed(
			Effect.promise(async () => {
				const nowMs = await readApiFn().readTickTimeFn();
				if (!Number.isFinite(nowMs) || nowMs < 0)
					throw new Error("The host returned an invalid simulation clock value.");
				return nowMs;
			}),
		),
);
