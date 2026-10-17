import { Effect } from "effect";
import { AccountMailTemplates } from "../constant/AccountMailTemplates";
import { LegalMailAttachments } from "../constant/LegalMailAttachments";
import { WelcomeMailLinks } from "../constant/WelcomeMailLinks";
import { MailError } from "../error/MailError";
import type { MailContent } from "../type/MailContent";
import { renderAccountMailTemplateFx } from "./renderAccountMailTemplateFx";

export const renderWelcomeMailFx = Effect.fn("renderWelcomeMailFx")(
	(props: {
		readonly name: string;
		readonly email: string;
		readonly origin: string;
		readonly artworkUrl?: string;
	}) =>
		Effect.gen(function* () {
			const links = yield* Effect.try({
				try: () => ({
					dashboardUrl: new URL(WelcomeMailLinks.dashboard, props.origin).href,
					fullGameUrl: new URL(WelcomeMailLinks.fullGame, props.origin).href,
				}),
				catch: () =>
					new MailError({
						reason: "unavailable",
					}),
			});
			const rendered = yield* renderAccountMailTemplateFx(AccountMailTemplates.welcome, {
				...props,
				...links,
			});
			return {
				subject: `Make yourself at home — ${props.name}`,
				...rendered,
				attachments: LegalMailAttachments,
			} satisfies MailContent;
		}),
);
