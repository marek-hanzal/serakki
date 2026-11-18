import type { PropsWithChildren } from "react";

import { ItemDetailContext } from "~/item-detail-frame/context/ItemDetailContext";
import { useItemDetailController } from "~/item-detail-frame/ui/useItemDetailController";

interface ItemDetailProviderProps extends useItemDetailController.Props {}

/** Binds one exact Item Detail target and modal lifecycle to its Game shell. */
export const ItemDetailProvider = ({
	children,
	game,
	gameMenu,
}: PropsWithChildren<ItemDetailProviderProps>) => {
	const { control } = useItemDetailController({
		game,
		gameMenu,
	});
	return <ItemDetailContext.Provider value={control}>{children}</ItemDetailContext.Provider>;
};
