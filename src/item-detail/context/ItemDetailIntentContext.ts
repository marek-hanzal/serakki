import { createContext } from "react";

import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Admission for the exact retained Detail content; absence admits no gameplay intent. */
export const ItemDetailIntentContext = createContext<
	| {
			readonly canSubmitFn: (ownerItemId: IdSchema.Type) => boolean;
	  }
	| undefined
>(undefined);
