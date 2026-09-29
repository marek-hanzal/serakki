import type { PropsWithChildren } from "react";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { PackageGameEngine } from "~/installed-game/type/Game";
import {
	GameEngineContext,
	PackageGameEngineContext,
} from "~/game-presentation/context/GameEngineContext";

/** Publishes one exact playable session to shared gameplay presentation. */
export const GameEngineProvider = ({
	children,
	game,
}: PropsWithChildren<{
	readonly game: GameEngine;
}>) => <GameEngineContext value={game}>{children}</GameEngineContext>;

/** Publishes the installed-package capability alongside shared gameplay. */
export const PackageGameEngineProvider = ({
	children,
	game,
}: PropsWithChildren<{
	readonly game: PackageGameEngine;
}>) => (
	<GameEngineProvider game={game}>
		<PackageGameEngineContext value={game}>{children}</PackageGameEngineContext>
	</GameEngineProvider>
);
