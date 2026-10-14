import { Effect } from "effect";
import { hc, parseResponse } from "hono/client";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { DiagnosticsApi } from "~/application-backend/http/DiagnosticsApi";
import type { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";

/** Reporting remains disposable and never replaces the game's original failure. */
export const createHttpGameIncidentStorageFx = Effect.fn("createHttpGameIncidentStorageFx")(
	(connection: BackendConnection) => {
		const client = hc<typeof DiagnosticsApi>(connection.baseUrl, {
			fetch: connection.fetchFn,
		});
		return Effect.succeed({
			writeFx: (incident) =>
				Effect.sync(() => {
					const { saveBytes, ...metadata } = incident;
					void parseResponse(
						client.diagnostics.incident.$post({
							form: {
								metadata: JSON.stringify(metadata),
								save: new File(
									[
										Uint8Array.from(saveBytes),
									],
									"save.serasave",
									{
										type: "application/octet-stream",
									},
								),
							},
						}),
					).catch((cause) =>
						console.warn("Serakki could not write the latest game incident.", cause),
					);
				}),
		} satisfies GameIncidentStorage);
	},
);
