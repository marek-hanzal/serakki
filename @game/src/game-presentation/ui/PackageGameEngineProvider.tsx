import type { PropsWithChildren } from "react";
import type { PackageGameEngine } from "~/installed-game/type/PackageGameEngine";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { PackageGameEngineContext } from "~/game-presentation/context/PackageGameEngineContext";
import { GamePackTranslationProvider } from "~/game-presentation/ui/GamePackTranslationProvider";

/** Publishes the installed-package capability alongside shared gameplay. */
export const PackageGameEngineProvider = ({
	children,
	game,
}: PropsWithChildren<{
	readonly game: PackageGameEngine;
}>) => (
	<GameEngineProvider game={game}>
		<GamePackTranslationProvider config={game.config}>
			<PackageGameEngineContext value={game}>{children}</PackageGameEngineContext>
		</GamePackTranslationProvider>
	</GameEngineProvider>
);
