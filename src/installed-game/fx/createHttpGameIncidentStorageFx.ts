import { diagnosticsIncidentFn } from "~/application-backend/serverfn/diagnosticsIncidentFn";
import { Effect } from "effect";
import { type BackendConnection } from "~/backend-connection/service/BackendConnection";
import { type GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
/** Accepted archive I/O settles before close; reporting failure never replaces the game's original failure. */
export const createHttpGameIncidentStorageFx = Effect.fn("createHttpGameIncidentStorageFx")(
	(connection: BackendConnection) => {
		return Effect.succeed({
			writeFx: (incident) =>
				Effect.tryPromise(() =>
					diagnosticsIncidentFn({
						fetch: connection.fetchFn,
						data: {
							...incident,
							saveBytes: Uint8Array.from(incident.saveBytes),
						},
					}),
				).pipe(
					Effect.catch((cause) =>
						Effect.sync(() => {
							console.warn(
								"Serakki could not write the latest game incident.",
								cause,
							);
						}),
					),
				),
		} satisfies GameIncidentStorage);
	},
);
