import { Effect } from "effect";
import { MailError } from "../../authentication-mail/error/MailError.ts";
import { AccountMailTemplatesSchema } from "../../authentication-mail/schema/AccountMailTemplatesSchema.ts";
import { createAuthMailDocumentFn } from "../fn/createAuthMailDocumentFn.ts";
import { compileMailFx } from "./compileMailFx.ts";

/** MJML and plain-text conversion finish before the runtime receives its fixed templates. */
export const compileAccountMailTemplatesFx = Effect.fn("compileAccountMailTemplatesFx")(() =>
	Effect.gen(function* () {
		const otp = yield* compileMailFx(createAuthMailDocumentFn());
		return yield* Effect.try({
			try: () =>
				AccountMailTemplatesSchema.parse({
					otp,
				}),
			catch: () =>
				new MailError({
					reason: "unavailable",
				}),
		});
	}),
);
