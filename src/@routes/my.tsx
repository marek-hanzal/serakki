import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect, Exit, Option } from "effect";
import { match } from "ts-pattern";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { MyLayout } from "~/my/ui/MyLayout";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import type { RootContext } from "~/application-shell/context/RootContext";
import { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";
import stylesheetUrl from "~/main.css?url";
export const Route = createFileRoute("/my")({
	ssr: false,
	preload: false,
	head: () => ({
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
		],
	}),
	beforeLoad: async ({
		context,
		abortController,
		location,
		matches,
	}): Promise<{
		readonly cloudAuth: BrowserAuth;
		readonly rendererRuntime: RootContext["rendererRuntime"];
		readonly cloudPreferencesFx: Effect.Effect<void, unknown>;
	}> =>
		createClientOnlyFn(async () => {
			const welcome = matches.some((match) => match.routeId === "/my/welcome");
			const welcomeReturn = welcome
				? RegistrationSearchSchema.parse(location.search).return
				: undefined;
			const exit = await Effect.runPromiseExit(context.cloudActivationFx, {
				signal: abortController.signal,
			});
			if (Exit.isFailure(exit)) {
				const failure = readExactCauseFailureFn(exit.cause);
				if (Option.isSome(failure) && failure.value instanceof HostedAuthError) {
					const destination = match(failure.value.reason)
						.with("session", () =>
							welcome ? ("/register/link-expired" as const) : ("/login" as const),
						)
						.with("unavailable", () =>
							welcome ? ("/register/setup-failed" as const) : undefined,
						)
						.exhaustive();
					if (destination !== undefined)
						throw redirect({
							to: destination,
							search: {
								return: welcome ? welcomeReturn : location.href,
							},
							reloadDocument: true,
							replace: true,
						});
				}
				throw Option.isSome(failure) ? failure.value : exit.cause;
			}
			const admitted = exit.value;
			if (admitted.cloudAuth.isRevokedFn())
				throw redirect({
					to: welcome ? "/register/link-expired" : "/login",
					search: {
						return: welcome ? welcomeReturn : location.href,
					},
					reloadDocument: true,
					replace: true,
				});
			return admitted;
		})(),
	component: createClientOnlyFn(() => <MyLayout auth={Route.useRouteContext().cloudAuth} />),
});
