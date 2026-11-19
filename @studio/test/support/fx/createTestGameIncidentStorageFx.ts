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
				Effect.tryPromise(async () => {
					await readApiFn()?.writeFn(incident);
				}).pipe(
					Effect.catch((cause) =>
						Effect.sync(() => {
							console.warn(
								"Serakki could not write the latest game incident.",
								cause,
							);
						}),
					),
				),
		} satisfies GameIncidentStorage),
);
