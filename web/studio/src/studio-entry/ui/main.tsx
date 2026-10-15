import { Effect } from "effect";
import { mountAuthenticatedDocumentFx } from "~/authentication/fx/mountAuthenticatedDocumentFx";
import "../style/studio.css";

const element = document.getElementById("root");
if (element === null) throw new Error("The Studio document has no mount element.");
const myUrl = import.meta.env.VITE_SERAKKI_MY_URL;
if (typeof myUrl !== "string" || myUrl.length === 0)
	throw new Error("Studio requires VITE_SERAKKI_MY_URL.");

void Effect.runPromise(
	mountAuthenticatedDocumentFx({
		element,
		apiUrl: import.meta.env.VITE_SERAKKI_API_URL,
		myUrl,
		mountFx: (auth) =>
			Effect.gen(function* () {
				const { mountStudioFx } = yield* Effect.tryPromise(() => import("./mountStudioFx"));
				yield* mountStudioFx(element, myUrl, auth.fetchFn);
			}),
	}),
);

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
