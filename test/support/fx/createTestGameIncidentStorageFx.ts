import { Effect } from "effect";
import type { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";

/** Provides disposable callback incident storage to higher-level Game scenarios. */
export const createTestGameIncidentStorageFx = Effect.fn("createTestGameIncidentStorageFx")(
	(
		readApiFn: () =>
			| {
					writeFn: (
						incident: import("~/game-incident/schema/GameIncidentWriteSchema").GameIncidentWriteSchema.Type,
					) => Promise<void>;
			  }
			| undefined,
	) =>
		Effect.succeed({
			writeFx: (incident) =>
				Effect.sync(() => {
					try {
						const api = readApiFn();
						if (api === undefined) return;
						void api.writeFn(incident).catch((cause) => {
							console.warn(
								"Serakki could not write the latest game incident.",
								cause,
							);
						});
					} catch (cause) {
						console.warn("Serakki could not write the latest game incident.", cause);
					}
				}),
		} satisfies GameIncidentStorage),
);
