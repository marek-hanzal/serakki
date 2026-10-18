import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Exit, Option } from "effect";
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
			if (Exit.isFailure(exit)) {
				const failure = readExactCauseFailureFn(exit.cause);
				if (Option.isSome(failure) && failure.value instanceof RegistrationError)
					throw redirect({
						to:
							failure.value.reason === "session"
								? "/login"
								: "/register/setup-failed",
						search: {
							return:
								failure.value.reason === "session" ? location.href : deps.return,
						},
						replace: true,
						reloadDocument: true,
					});
				throw Option.isSome(failure) ? failure.value : exit.cause;
			}
			// A cookie change during completion cannot publish another identity into this document.
			if (
				context.cloudAuth.isRevokedFn() ||
				exit.value.id !== context.cloudAuth.user.id ||
				exit.value.email !== context.cloudAuth.user.email
			)
				throw redirect({
					href: location.href,
					replace: true,
					reloadDocument: true,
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
