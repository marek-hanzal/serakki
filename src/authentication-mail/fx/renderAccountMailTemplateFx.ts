import { Effect } from "effect";
import { Eta } from "eta/core";
import { AccountMailTemplateConfig } from "../constant/AccountMailTemplateConfig";
import { AccountMailTemplates } from "../constant/AccountMailTemplates";
import { MailError } from "../error/MailError";
import type { AccountMailTemplatesSchema } from "../schema/AccountMailTemplatesSchema";

const htmlRenderer = new Eta({
	...AccountMailTemplateConfig,
	autoEscape: true,
});
const textRenderer = new Eta({
	...AccountMailTemplateConfig,
	autoEscape: false,
});

/** Eta caches only build-owned HTML/text templates; account values are separate render data. */
export const renderAccountMailTemplateFx = Effect.fn("renderAccountMailTemplateFx")(
	(template: keyof AccountMailTemplatesSchema.Type, props: renderAccountMailTemplateFx.Props) =>
		Effect.try({
			try: () => {
				const name = `@${template}`;
				const content = AccountMailTemplates[template];
				if (!htmlRenderer.templatesSync.get(name))
					htmlRenderer.loadTemplate(name, content.html);
				if (!textRenderer.templatesSync.get(name))
					textRenderer.loadTemplate(name, content.text);
				const values = {
					name: props.name,
					email: props.email,
					otp: props.otp,
					dashboardUrl: props.dashboardUrl,
					fullGameUrl: props.fullGameUrl,
					artworkCssUrl: props.artworkUrl?.replace(
						/[\\'"()\r\n<>]/g,
						(character) =>
							`%${character.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase()}`,
					),
				};
				return {
					html: htmlRenderer.render(name, values),
					text: textRenderer.render(name, values),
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
		readonly otp?: string;
		readonly dashboardUrl?: string;
		readonly fullGameUrl?: string;
		readonly artworkUrl?: string;
	}
}
