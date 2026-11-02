import { Effect } from "effect";
import type { Game } from "~/installed-game/type/Game";
import type { PackageGameEngine } from "~/installed-game/type/PackageGameEngine";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";

/** Scripted Worker observations plus explicit installed host capabilities. */
export const createInstalledGameFixture = (overrides: Partial<Game> = {}) => {
	const fixture = createGameEngineFixture(overrides.config);
	const game = {
		...fixture.game,
		diagnosticSessionId: crypto.randomUUID(),
		acknowledgeEntryFx: Effect.succeed(false),
		manualSaveFx: Effect.void,
		listSavesFx: Effect.succeed([]),
		prepareRestoreFx: () => Effect.succeed(Effect.void),
		directory: {
			packageId: "package:test",
			contentHash: "content:test",
			title: "Test game",
			version: "1.0",
			serakki: "1.0",
			projectRevision: 1,
			source: "user",
		},
		saveKey: {
			packageId: "package:test",
		},
		...overrides,
	} satisfies PackageGameEngine;
	return {
		...fixture,
		game,
	};
};
