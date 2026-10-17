import { Effect } from "effect";
import { Eta } from "eta/core";
import { convert } from "html-to-text";
import mjml2html from "mjml";
import { MailError } from "../../authentication-mail/error/MailError.ts";
import { AccountMailTemplateConfig } from "../../authentication-mail/constant/AccountMailTemplateConfig.ts";

const templateCompiler = new Eta(AccountMailTemplateConfig);

/** The compiler boundary sanitizes native failures and derives text from the same final document. */
export const compileMailFx = Effect.fn("compileMailFx")((document: string) =>
	Effect.tryPromise({
		try: async () => {
			const { html } = await mjml2html(document, {
				validationLevel: "strict",
				ignoreIncludes: true,
				fonts: {},
				minify: true,
				minifyOptions: {
					// Eta owns conditional CSS blocks, so HTML minification must leave CSS intact.
					minifyCss: false,
				},
			});
			const text = convert(html, {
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
			});
			templateCompiler.compile(html);
			templateCompiler.compile(text);
			return {
				html,
				text,
			};
		},
		catch: () =>
			new MailError({
				reason: "unavailable",
			}),
	}),
);
