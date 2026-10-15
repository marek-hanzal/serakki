import { createContext } from "react";
import type { GameDocumentNavigation } from "../type/GameDocumentNavigation";

/** Browser bootstrap publishes admission only; no runtime capability enters Start serialization. */
export const GameDocumentAdmissionContext = createContext<
	| {
			readonly kind: "loading";
	  }
	| ({
			readonly kind: "ready";
	  } & GameDocumentNavigation)
	| {
			readonly kind: "failed";
			readonly error: unknown;
			readonly reloadFn: GameDocumentNavigation["reloadFn"];
	  }
>({
	kind: "loading",
});
