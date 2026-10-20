import { diagnosticsIncidentFn } from "~/application-backend/serverfn/diagnosticsIncidentFn";
import { Effect } from "effect";
import { type BackendConnection } from "~/backend-connection/service/BackendConnection";
import { type GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
/** Reporting remains disposable and never replaces the game's original failure. */
export const createHttpGameIncidentStorageFx = Effect.fn("createHttpGameIncidentStorageFx")(
	(connection: BackendConnection) => {
		return Effect.succeed({
			writeFx: (incident) =>
				Effect.sync(() => {
					void diagnosticsIncidentFn({
						fetch: connection.fetchFn,
						data: {
							...incident,
							saveBytes: Uint8Array.from(incident.saveBytes),
						},
					}).catch((cause) =>
						console.warn("Serakki could not write the latest game incident.", cause),
					);
				}),
		} satisfies GameIncidentStorage);
	},
);
