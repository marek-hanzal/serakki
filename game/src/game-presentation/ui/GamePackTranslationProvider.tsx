import { useMemo, type PropsWithChildren } from "react";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { createPackTranslationIndexFn } from "~/pack-translation/fn/createPackTranslationIndexFn";
import { GamePackTranslationContext } from "~/game-presentation/context/GamePackTranslationContext";

/** Prepares every locale once for this exact loaded configuration, independently of language changes. */
export const GamePackTranslationProvider = ({
	config,
	children,
}: PropsWithChildren<{
	readonly config: GameConfig;
}>) => {
	const index = useMemo(
		() => createPackTranslationIndexFn(config),
		[
			config,
		],
	);
	return <GamePackTranslationContext value={index}>{children}</GamePackTranslationContext>;
};
