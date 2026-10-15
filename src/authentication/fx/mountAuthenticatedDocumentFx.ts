import { Effect, type Scope } from "effect";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";
import { HostedAuthError } from "../error/HostedAuthError";
import type { BrowserAuth } from "../type/BrowserAuth";
import { createBrowserAuthFx } from "./createBrowserAuthFx";

/** Product startup and its Scope are acquired only after current API session admission. */
export const mountAuthenticatedDocumentFx = Effect.fn("mountAuthenticatedDocumentFx")(
	<E>({
		element,
		apiUrl,
		myUrl,
		mountFx,
	}: {
		readonly element: HTMLElement;
		readonly apiUrl: string;
		readonly myUrl: string;
		readonly mountFx: (auth: BrowserAuth) => Effect.Effect<unknown, E, Scope.Scope>;
	}) =>
		mountBrowserDocumentFx(
			Effect.gen(function* () {
				yield* Effect.sync(() => {
					element.textContent = "Checking your session…";
				});
				const auth = yield* createBrowserAuthFx({
					apiUrl,
					myUrl,
				});
				yield* mountFx(auth);
			}),
		).pipe(
			Effect.catch((error) =>
				Effect.sync(() => {
					if (error instanceof HostedAuthError && error.reason === "session") return;
					console.error("Serakki could not open.", error);
					const message = document.createElement("p");
					message.textContent = "Serakki could not open. Reload to try again.";
					const retry = document.createElement("button");
					retry.type = "button";
					retry.textContent = "Reload";
					retry.onclick = () => window.location.reload();
					element.replaceChildren(message, retry);
				}),
			),
		),
);
