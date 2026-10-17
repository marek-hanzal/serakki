import { Effect } from "effect";
import { convert } from "html-to-text";
import mjml2html from "mjml";
import { MailError } from "../../authentication-mail/error/MailError.ts";

/** The compiler boundary sanitizes native failures and derives text from the same final document. */
export const compileMailFx = Effect.fn("compileMailFx")((document: string) =>
	Effect.tryPromise({
		try: async () => {
			const { html } = await mjml2html(document, {
				validationLevel: "strict",
				ignoreIncludes: true,
				fonts: {},
			});
			return {
				html,
				text: convert(html, {
					wordwrap: false,
					selectors: [
						{
							selector: "img",
							format: "skip",
						},
						{
							selector: "[data-skip-in-text=true]",
							format: "skip",
						},
						{
							selector: "a",
							options: {
								linkBrackets: false,
								hideLinkHrefIfSameAsText: true,
							},
						},
						{
							selector: '[data-text-format="dataTable"]',
							format: "dataTable",
						},
					],
				}),
			};
		},
		catch: () =>
			new MailError({
				reason: "unavailable",
			}),
	}),
);
