import { Effect } from "effect";
import Mustache from "mustache";
import { MailError } from "../error/MailError";
import type { AccountMailTemplatesSchema } from "../schema/AccountMailTemplatesSchema";

/** Mustache only caches the six immutable template strings, never rendered account data. */
export const renderAccountMailTemplateFx = Effect.fn("renderAccountMailTemplateFx")(
	(template: AccountMailTemplatesSchema.Template, props: renderAccountMailTemplateFx.Props) =>
		Effect.try({
			try: () => {
				const values = {
					name: props.name,
					email: props.email,
					url: props.url,
					dashboardUrl: props.dashboardUrl,
					fullGameUrl: props.fullGameUrl,
					artworkCssUrl: props.artworkUrl?.replace(
						/[\\'"()\r\n<>]/g,
						(character) =>
							`%${character.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase()}`,
					),
				};
				return {
					html: Mustache.render(template.html, values),
					text: Mustache.render(template.text, values, undefined, {
						escape: (value: string) => value,
					}),
				};
			},
			catch: () =>
				new MailError({
					reason: "unavailable",
				}),
		}),
);

export namespace renderAccountMailTemplateFx {
	export interface Props {
		readonly name: string;
		readonly email: string;
		readonly url?: string;
		readonly dashboardUrl?: string;
		readonly fullGameUrl?: string;
		readonly artworkUrl?: string;
	}
}
