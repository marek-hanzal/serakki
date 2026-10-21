import { Effect } from "effect";
import { createHash } from "node:crypto";
import type { WelcomeMail } from "../service/WelcomeMail";
import { LegalMailAttachments } from "../constant/LegalMailAttachments";
import { MailError } from "../error/MailError";
import { renderAccountMailTemplateFx } from "./renderAccountMailTemplateFx";
import { sendMailFx } from "./sendMailFx";

/** Render once after registration; bounded retries retain identical content and account identity. */
export const createWelcomeMailFx = Effect.fn("createWelcomeMailFx")(function* (options: {
	readonly origin: string;
	readonly apiKey: string | undefined;
	readonly sender: string | undefined;
	readonly name: string | undefined;
	readonly fetchFn?: typeof fetch;
}) {
	const sendFx: WelcomeMail["sendFx"] = (user) =>
		Effect.gen(function* () {
			const dashboardUrl = yield* Effect.try({
				try: () => new URL("/my/hub", options.origin).href,
				catch: () =>
					new MailError({
						reason: "unavailable",
					}),
			});
			const rendered = yield* renderAccountMailTemplateFx({
				template: "welcome",
				name: options.name ?? "Serakki",
				email: user.email,
				dashboardUrl,
			});
			yield* sendMailFx({
				...options,
				recipient: user.email,
				content: {
					subject: `Make yourself at home — ${options.name ?? "Serakki"}`,
					...rendered,
					attachments: LegalMailAttachments,
				},
				idempotencyKey: `welcome/${createHash("sha256").update(user.id).digest("hex")}`,
			});
		});
	return {
		sendFx,
	} satisfies WelcomeMail;
});
