import { Effect } from "effect";
import type { MailContent } from "../type/MailContent";
import { renderAccountMailTemplateFx } from "./renderAccountMailTemplateFx";

/** Rendering presents a native code without admitting an account or credential. */
export const renderAuthMailFx = Effect.fn("renderAuthMailFx")((props: renderAuthMailFx.Props) =>
	Effect.gen(function* () {
		const rendered = yield* renderAccountMailTemplateFx("otp", props);
		return {
			subject: `Your sign-in code — ${props.name}`,
			...rendered,
		} satisfies MailContent;
	}),
);

export namespace renderAuthMailFx {
	export interface Props {
		readonly name: string;
		readonly email: string;
		readonly otp: string;
		readonly artworkUrl?: string;
	}
}
