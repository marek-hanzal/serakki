import { Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { mountStudioDocumentFx } from "./studio-entry/ui/mountStudioDocumentFx";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";

void Effect.runPromise(
	mountBrowserDocumentFx(mountStudioDocumentFx()).pipe(
		Effect.catchCause((cause) =>
			Effect.sync(() => {
				const failure = readExactCauseFailureFn(cause);
				if (
					Option.isSome(failure) &&
					failure.value instanceof HostedAuthError &&
					failure.value.reason === "session"
				)
					return;
				console.error("Serakki Studio could not open.", cause);
				const status = document.createElement("main");
				status.dataset.ui = "StudioStatus";
				const message = document.createElement("p");
				message.textContent = "Serakki Studio could not open. Reload to try again.";
				const back = document.createElement("a");
				back.href = new URL(
					HostedAccountRouter.buildLocation({
						to: "/",
					}).href,
					import.meta.env.VITE_SERAKKI_MY_URL,
				).href;
				back.textContent = "Back to My";
				status.append(message, back);
				document.body.replaceChildren(status);
			}),
		),
	),
);

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
