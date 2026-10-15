import { Effect } from "effect";
import { z } from "zod";
import { mountAuthenticatedDocumentFx } from "~/authentication/fx/mountAuthenticatedDocumentFx";
import "../style/main.css";

const element = document.getElementById("root");
if (element === null) throw new Error("The Game document has no mount element.");
const myUrl = z.url().parse(import.meta.env.VITE_SERAKKI_MY_URL);
const apiUrl = z.url().parse(import.meta.env.VITE_SERAKKI_API_URL);
void Effect.runPromise(
	mountAuthenticatedDocumentFx({
		element,
		apiUrl,
		myUrl,
		mountFx: (auth) =>
			Effect.gen(function* () {
				const { mountHostedGameFx } = yield* Effect.tryPromise(
					() => import("./mountHostedGameFx"),
				);
				yield* mountHostedGameFx({
					element,
					apiUrl,
					myUrl,
					fetchFn: auth.fetchFn,
				});
			}),
	}),
);

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
