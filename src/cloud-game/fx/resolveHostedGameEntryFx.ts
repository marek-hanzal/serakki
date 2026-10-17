import { Effect } from "effect";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace resolveHostedGameEntryFx {
	export interface Props {
		readonly packageId?: IdSchema.Type;
		readonly newGame?: boolean;
	}
}

/** Direct entry resolves the same explicit default as Hub without acquiring another product. */
export const resolveHostedGameEntryFx = Effect.fn("resolveHostedGameEntryFx")(
	(entry: resolveHostedGameEntryFx.Props) =>
		Effect.gen(function* () {
			const storage = yield* GameDirectoryStorage;
			const selected =
				entry.packageId === undefined
					? (yield* storage.listFx).find((candidate) => candidate.isDefault)
					: (yield* storage.readFx(entry.packageId)).find(
							(candidate) => candidate.packageId === entry.packageId,
						);
			if (selected === undefined)
				return yield* Effect.fail(new Error("The requested game is unavailable."));
			const saves = yield* GameSaveStorage;
			const slots = entry.newGame
				? yield* saves.listFx({
						packageId: selected.packageId,
					})
				: [];
			return {
				packageId: selected.packageId,
				title: selected.title,
				confirmNewGame: slots.some((slot) => slot.savedAt !== null),
			};
		}),
);
