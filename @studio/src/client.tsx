import { Effect } from "effect";
import { hydrateStartDocumentFx } from "~/renderer/fx/hydrateStartDocumentFx";

void Effect.runPromise(hydrateStartDocumentFx()).catch((cause) =>
	console.error("Serakki document failed.", cause),
);
