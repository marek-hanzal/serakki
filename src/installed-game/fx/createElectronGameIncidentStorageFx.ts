import { Effect } from "effect";
import type { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";

/** Starts a disposable native write; asynchronous failure never replaces the game's incident. */
export const createElectronGameIncidentStorageFx = Effect.fn("createElectronGameIncidentStorageFx")(
	(readApiFn: () => Window["serakki"]["incident"] | undefined) =>
		Effect.succeed({
			writeFx: (incident) =>
				Effect.sync(() => {
					const api = readApiFn();
					if (api === undefined) return;
					void api.writeFn(incident).catch((cause) => {
						console.warn("Serakki could not write the latest game incident.", cause);
					});
				}),
		} satisfies GameIncidentStorage),
);
