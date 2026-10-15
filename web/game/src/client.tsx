import { StartClient } from "@tanstack/react-start/client";
import { Cause, Effect, Option } from "effect";
import { hydrateRoot } from "react-dom/client";
import { z } from "zod";
import { createBrowserAuthFx } from "~/authentication/fx/createBrowserAuthFx";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";
import { createHostedAccountLoginNavigationFx } from "~/account-navigation/fx/createHostedAccountLoginNavigationFx";

import { GameDocumentAdmissionContext } from "./game-entry/ui/GameDocumentAdmissionContext";

const apiUrl = z.url().parse(import.meta.env.VITE_SERAKKI_API_URL);
const myUrl = z.url().parse(import.meta.env.VITE_SERAKKI_MY_URL);
const documentNavigation = {
	returnToMyFn: () =>
		window.location.assign(
			new URL(
				HostedAccountRouter.buildLocation({
					to: "/",
				}).href,
				myUrl,
			).href,
		),
	reloadFn: () => window.location.reload(),
};
let hydrationStarted = false;

void Effect.runPromise(
	mountBrowserDocumentFx(
		Effect.scoped(
			Effect.gen(function* () {
				const { requestLoginFn } = yield* createHostedAccountLoginNavigationFx({
					myOrigin: myUrl,
					readCurrentUrlFn: () => document.URL,
					replaceFn: (url) => window.location.replace(url),
				});
				const auth = yield* createBrowserAuthFx({
					apiUrl,
					requestLoginFn,
					reloadFn: () => window.location.reload(),
				});
				// Keep the real host import after admission: ssr:false alone cannot prevent a download.
				const { acquireHostedGameDocumentFx } = yield* Effect.tryPromise(
					() => import("./game-entry/fx/acquireHostedGameDocumentFx"),
				);
				yield* acquireHostedGameDocumentFx({
					apiUrl,
					fetchFn: auth.fetchFn,
				});
				const { HostedGameDocumentProviders } = yield* Effect.tryPromise(
					() => import("./game-entry/ui/HostedGameDocumentProviders"),
				);
				yield* Effect.acquireRelease(
					Effect.sync(() => {
						hydrationStarted = true;
						return hydrateRoot(
							document,
							<HostedGameDocumentProviders>
								<GameDocumentAdmissionContext
									value={{
										kind: "ready",
										returnToMyFn: documentNavigation.returnToMyFn,
										reloadFn: documentNavigation.reloadFn,
									}}
								>
									<StartClient />
								</GameDocumentAdmissionContext>
							</HostedGameDocumentProviders>,
						);
					}),
					(root) => Effect.sync(() => root.unmount()),
				);
				yield* Effect.never;
			}),
		).pipe(
			Effect.catchCause((cause) =>
				Effect.gen(function* () {
					// Teardown failures remain failures; they cannot create a second root after discard.
					if (hydrationStarted || Cause.hasInterruptsOnly(cause))
						return yield* Effect.failCause(cause);
					const failure = readExactCauseFailureFn(cause);
					if (
						Option.isSome(failure) &&
						failure.value instanceof HostedAuthError &&
						failure.value.reason === "session"
					)
						return;
					console.error("Game document failed to start.", cause);
					yield* Effect.acquireRelease(
						Effect.sync(() => {
							hydrationStarted = true;
							return hydrateRoot(
								document,
								<GameDocumentAdmissionContext
									value={{
										kind: "failed",
										reloadFn: documentNavigation.reloadFn,
										error: cause,
									}}
								>
									<StartClient />
								</GameDocumentAdmissionContext>,
							);
						}),
						(root) => Effect.sync(() => root.unmount()),
					);
				}),
			),
		),
	),
).catch((cause) => console.error("Game document lifetime failed.", cause));

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
