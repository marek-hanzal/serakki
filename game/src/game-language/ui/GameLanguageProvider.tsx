import type { PropsWithChildren } from "react";
import { useAtomValue } from "@effect/atom-react";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import { GameLanguageContext } from "~/game-language/ui/GameLanguageContext";

/** Player composition borrows the Atom's value; this provider owns no language state. */
export const GameLanguageProvider = ({ children }: PropsWithChildren) => {
	const language = useAtomValue(GameLanguageAtom);
	return <GameLanguageContext value={language}>{children}</GameLanguageContext>;
};
