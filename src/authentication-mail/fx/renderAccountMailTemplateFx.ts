import { Effect } from "effect";
import { Eta } from "eta/core";
import { AccountMailTemplateConfig } from "../constant/AccountMailTemplateConfig";
import { AccountMailTemplates } from "../constant/AccountMailTemplates";
import { MailError } from "../error/MailError";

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
	(props: renderAccountMailTemplateFx.Props) =>
		Effect.try({
			try: () => {
				const name = `@${props.template ?? "otp"}`;
				const content = AccountMailTemplates[props.template ?? "otp"];
				if (!htmlRenderer.templatesSync.get(name))
					htmlRenderer.loadTemplate(name, content.html);
				if (!textRenderer.templatesSync.get(name))
					textRenderer.loadTemplate(name, content.text);
				const values = {
					...props,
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
	export type Props = {
		readonly name: string;
		readonly email: string;
		readonly artworkUrl?: string;
	} & (
		| {
				readonly template?: "otp";
				readonly otp: string;
		  }
		| {
				readonly template: "welcome";
				readonly dashboardUrl: string;
		  }
	);
}
