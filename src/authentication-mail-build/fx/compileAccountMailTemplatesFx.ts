import { Effect } from "effect";
import { MailError } from "../../authentication-mail/error/MailError.ts";
import { AccountMailTemplatesSchema } from "../../authentication-mail/schema/AccountMailTemplatesSchema.ts";
import { createAuthMailDocumentFn } from "../fn/createAuthMailDocumentFn.ts";
import { createWelcomeMailDocumentFn } from "../fn/createWelcomeMailDocumentFn.ts";
import { compileMailFx } from "./compileMailFx.ts";

/** MJML and plain-text conversion finish before the runtime receives its three fixed templates. */
export const compileAccountMailTemplatesFx = Effect.fn("compileAccountMailTemplatesFx")(() =>
	Effect.gen(function* () {
		const login = yield* compileMailFx(createAuthMailDocumentFn(false));
		const registration = yield* compileMailFx(createAuthMailDocumentFn(true));
		const welcome = yield* compileMailFx(
			createWelcomeMailDocumentFn(process.env.SERAKKI_PUBLIC_ORIGIN),
		);
		return yield* Effect.try({
			try: () =>
				AccountMailTemplatesSchema.parse({
					login,
					registration,
					welcome,
				}),
			catch: () =>
				new MailError({
					reason: "unavailable",
				}),
		});
	}),
);
