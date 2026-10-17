import { Effect } from "effect";
import { AccountMailTemplates } from "../constant/AccountMailTemplates";
import type { MailContent } from "../type/MailContent";
import { renderAccountMailTemplateFx } from "./renderAccountMailTemplateFx";

/** Rendering never admits, shortens or fetches the native one-time URL. */
export const renderAuthMailFx = Effect.fn("renderAuthMailFx")((props: renderAuthMailFx.Props) =>
	Effect.gen(function* () {
		const action = props.registration ? "Confirm your email" : "Sign in";
		const rendered = yield* renderAccountMailTemplateFx(
			props.registration ? AccountMailTemplates.registration : AccountMailTemplates.login,
			props,
		);
		return {
			subject: `${action} — ${props.name}`,
			...rendered,
		} satisfies MailContent;
	}),
);

export namespace renderAuthMailFx {
	export interface Props {
		readonly name: string;
		readonly email: string;
		readonly url: string;
		readonly registration: boolean;
		readonly artworkUrl?: string;
	}
}
