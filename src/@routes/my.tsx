import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { MyLayout } from "~/my/ui/MyLayout";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import type { RootContext } from "~/application-shell/context/RootContext";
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
	}): Promise<{
		readonly cloudAuth: BrowserAuth;
		readonly rendererRuntime: RootContext["rendererRuntime"];
		readonly cloudPreferencesFx: Effect.Effect<void, unknown>;
	}> =>
		createClientOnlyFn(async () => {
			const exit = await Effect.runPromiseExit(context.cloudActivationFx, {
				signal: abortController.signal,
			});
			if (Exit.isFailure(exit)) {
				const failure = readExactCauseFailureFn(exit.cause);
				if (
					Option.isSome(failure) &&
					failure.value instanceof HostedAuthError &&
					failure.value.reason === "session"
				)
					throw redirect({
						to: "/login",
						search: {
							return: location.href,
						},
						reloadDocument: true,
						replace: true,
					});
				throw Option.isSome(failure) ? failure.value : exit.cause;
			}
			const admitted = exit.value;
			if (admitted.cloudAuth.isRevokedFn())
				throw redirect({
					to: "/login",
					search: {
						return: location.href,
					},
					reloadDocument: true,
					replace: true,
				});
			return admitted;
		})(),
	component: createClientOnlyFn(() => <MyLayout auth={Route.useRouteContext().cloudAuth} />),
});
