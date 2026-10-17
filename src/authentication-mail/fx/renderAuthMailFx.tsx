import { Button, Hr, Link, render, Section, Text, toPlainText } from "react-email";
import { Effect } from "effect";
import { MailError } from "../error/MailError";
import { AccountMailLayout } from "../template/AccountMailLayout";
import type { MailContent } from "../type/MailContent";

function MagicLinkEmail({
	name,
	email,
	url,
	registration,
	action,
	artworkUrl,
}: renderAuthMailFx.Props & {
	readonly action: string;
}) {
	return (
		<AccountMailLayout
			name={name}
			email={email}
			title={registration ? "Your next" : "Welcome"}
			emphasis={registration ? "what if?" : "back."}
			preview={`${action} to continue to Serakki. Your link expires in 15 minutes.`}
			artworkUrl={artworkUrl}
			variant="auth"
		>
			<Text className="m-0 mb-7 text-base leading-[26px]">
				{registration
					? "A world of possibilities is waiting. Confirm your email to finish creating your Serakki account."
					: "Ready to see where your next idea takes you? Use the link below to sign in to your Serakki account."}
			</Text>
			<Section className="text-center">
				<Button
					href={url}
					className="rounded-lg bg-accent px-6 py-4 text-base leading-[22px] font-bold text-ink no-underline"
				>
					{action}
				</Button>
			</Section>
			<Text className="m-0 mt-6 text-center text-sm leading-[22px] text-muted-paper">
				Open this link in the browser where you requested it. It expires in 15 minutes and
				can only be used once.
			</Text>
			<Text className="m-0 mt-2 text-center text-xs leading-5 text-muted-paper">
				If you did not request this email, you can safely ignore it.
			</Text>
			<Hr className="my-6 border-border-paper" />
			<Text className="m-0 text-xs leading-5 text-muted-paper">
				Button not working? Copy and paste this link into the same browser:
			</Text>
			<Text className="m-0 mt-2 text-xs leading-5 break-all">
				<Link
					href={url}
					className="break-all text-link-paper underline"
				>
					{url}
				</Link>
			</Text>
		</AccountMailLayout>
	);
}

/** React Email owns HTML compatibility and plain-text conversion; rendering never admits or fetches a link. */
export const renderAuthMailFx = Effect.fn("renderAuthMailFx")((props: renderAuthMailFx.Props) =>
	Effect.tryPromise({
		try: async (): Promise<MailContent> => {
			const action = props.registration ? "Confirm your email" : "Sign in";
			const html = await render(
				<MagicLinkEmail
					{...props}
					action={action}
				/>,
			);
			return {
				subject: `${action} — ${props.name}`,
				html,
				text: toPlainText(html, {
					wordwrap: false,
				}),
			};
		},
		catch: () =>
			new MailError({
				reason: "unavailable",
			}),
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
