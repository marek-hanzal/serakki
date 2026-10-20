import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RegistrationError } from "~/registration/error/RegistrationError";
import { completeBrowserRegistrationFx } from "~/registration/fx/completeBrowserRegistrationFx";
import { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";
import { MyWelcome } from "~/my/ui/MyWelcome";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";

export const Route = createFileRoute("/my/welcome")({
	preload: false,
	validateSearch: RegistrationSearchSchema,
	loaderDeps: ({ search }) => search,
	loader: ({ context, abortController, deps, location }) =>
		createClientOnlyFn(async () => {
			const exit = await context.rendererRuntime.runPromiseExit(
				completeBrowserRegistrationFx({
					fetchFn: context.cloudAuth.fetchFn,
				}),
				{
					signal: abortController.signal,
				},
			);
			let rejection: RegistrationError | undefined;
			if (Exit.isFailure(exit)) {
				const failure = readExactCauseFailureFn(exit.cause);
				if (Option.isSome(failure) && failure.value instanceof RegistrationError)
					rejection = failure.value;
				else throw Option.isSome(failure) ? failure.value : exit.cause;
			}
			if (context.cloudAuth.isRevokedFn()) {
				// Auth already owns the document destination, including sign-out. Await route or host
				// retirement so this completion cannot replace its handoff with another navigation.
				const retirement = await context.rendererRuntime.runPromiseExit(Effect.never, {
					signal: abortController.signal,
				});
				if (Exit.isFailure(retirement)) throw retirement.cause;
				return;
			}
			if (rejection !== undefined)
				throw redirect({
					to: rejection.reason === "session" ? "/login" : "/register/setup-failed",
					search: {
						return: rejection.reason === "session" ? location.href : deps.return,
					},
					replace: true,
					reloadDocument: true,
				});
			// A cookie change during completion cannot publish another identity into this document.
			if (
				Exit.isSuccess(exit) &&
				(exit.value.id !== context.cloudAuth.user.id ||
					exit.value.email !== context.cloudAuth.user.email)
			)
				throw redirect({
					href: location.href,
					replace: true,
					reloadDocument: true,
				});
			// Landing intent skips only the greeting, after exact account settlement and identity admission.
			const miniClaimHref = new URL("/my/mini/claim", window.location.origin).href;
			if (deps.return === "/my/mini/claim" || deps.return === miniClaimHref)
				throw redirect({
					to: "/my/mini/claim",
					replace: true,
				});
		})(),
	head: () => ({
		meta: [
			{
				title: "Welcome to Serakki Hub",
			},
		],
	}),
	pendingComponent: createClientOnlyFn(LoadingScreen),
	component: createClientOnlyFn(MyWelcome),
});
