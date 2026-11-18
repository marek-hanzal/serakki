import { Effect } from "effect";
import type { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";

export const createElectronGameDirectorySelectionFx = Effect.fn(
	"createElectronGameDirectorySelectionFx",
)((selectDirectoryFn: () => Promise<string | null>) =>
	Effect.succeed({
		selectImportDirectoryFx: Effect.tryPromise({
			try: selectDirectoryFn,
			catch: (cause) => cause,
		}),
	} satisfies GameDirectorySelection),
);
