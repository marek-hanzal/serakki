import { createContext } from "react";

import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import type { ItemLineReference } from "~/item-detail/type/ItemLineReference";

/** Admits new intent from the exact retained Detail and its live Lines; absence is inert. */
export const ItemDetailIntentContext = createContext<
	| {
			readonly origin: Extract<
				GameWorkerProtocolSchema.Origin,
				{
					readonly kind: "detail";
				}
			>;
			readonly owner: BoardItemReference | undefined;
			readonly canSubmitFn: (props: ItemLineReference) => boolean;
	  }
	| undefined
>(undefined);
