import { createContext } from "react";

import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import type { readItemLinePresentationFx } from "~/item-detail/fx/readItemLinePresentationFx";

/** Admits new intent from the exact retained Detail and its live Lines; absence is inert. */
export const ItemDetailIntentContext = createContext<
	| {
			readonly origin: {
				readonly kind: "detail";
				readonly watchId: number;
			};
			readonly owner: BoardItemReference | undefined;
			readonly canSubmitFn: (props: readItemLinePresentationFx.Props) => boolean;
	  }
	| undefined
>(undefined);
