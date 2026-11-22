import { useContext } from "react";
import { GameLanguageContext } from "~/game-language/ui/GameLanguageContext";
import { GamePackTranslationContext } from "~/game-presentation/context/GamePackTranslationContext";
import type { PackTranslationLookup } from "~/pack-translation/type/PackTranslationLookup";

const sourceLookup: PackTranslationLookup = {
	translateGameFn: (_field, source) => source,
	translateItemFn: (_itemUid, _field, source) => source,
	translateLineFn: (_lineUid, _field, source) => source,
	translateSpaceFn: (_spaceUid, _field, source) => source,
	translateHintFn: (_ownerItemUid, _conditionUid, source) => source,
	translateCounterFn: (_counterUid, source) => source,
};

/** Selects an already prepared locale; authored lookup never reaches the built-in UI dictionary. */
export const useGamePackTranslation = (): PackTranslationLookup => {
	const index = useContext(GamePackTranslationContext);
	const language = useContext(GameLanguageContext);
	return (language === "en" ? undefined : index?.[language]) ?? sourceLookup;
};
