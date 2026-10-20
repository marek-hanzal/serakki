import type { PropsWithChildren } from "react";
import type { PackageGameEngine } from "~/installed-game/type/PackageGameEngine";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { PackageGameEngineContext } from "~/game-presentation/context/PackageGameEngineContext";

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
