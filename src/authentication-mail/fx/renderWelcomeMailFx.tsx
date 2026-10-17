import { Button, Heading, Hr, Link, render, Section, Text, toPlainText } from "react-email";
import { Effect } from "effect";
import { miniDownloadPlatforms } from "~/site-download/config/miniDownloadPlatforms";
import { AccountMailLayout } from "../template/AccountMailLayout";
import { MailError } from "../error/MailError";
import { WelcomeMailLinks } from "../constant/WelcomeMailLinks";
import { LegalMailAttachments } from "../constant/LegalMailAttachments";
import type { MailContent } from "../type/MailContent";

function WelcomeEmail({
	name,
	email,
	dashboardUrl,
	fullGameUrl,
	artworkUrl,
}: {
	readonly name: string;
	readonly email: string;
	readonly dashboardUrl: string;
	readonly fullGameUrl: string;
	readonly artworkUrl?: string;
}) {
	return (
		<AccountMailLayout
			name={name}
			email={email}
			title="Make yourself"
			emphasis="at home."
			preview="You’re in. Serakki Mini is my welcome gift to you."
			artworkUrl={artworkUrl}
			variant="welcome"
		>
			<Text className="m-0 mb-6 text-base leading-[26px]">
				You’re in. Thanks for giving Serakki a try. I’ve got something for you.
			</Text>
			<Heading
				as="h2"
				className="m-0 mb-3 text-[28px] leading-8 font-bold tracking-[-0.5px]"
			>
				Your first world is on me.
			</Heading>
			<Text className="m-0 mb-6 text-base leading-[26px]">
				Meet Serakki Mini: an interactive discovery game in a compact world with a story of
				its own.
			</Text>
			<Section className="mb-6 rounded-xl bg-[#efe3ed]">
				<Text className="m-0 px-5 pt-4 pb-2 text-base leading-6 font-bold">
					It starts with “just five minutes.”
				</Text>
				<Text className="m-0 px-5 pb-4 text-sm leading-[22px]">
					Claim Mini for free in Serakki Hub. One recipe leads to another, and suddenly
					you’ve got a whole list of things you want to try.
				</Text>
			</Section>
			<Section className="text-center">
				<Button
					href={dashboardUrl}
					className="rounded-lg bg-accent px-6 py-4 text-base leading-[22px] font-bold text-ink no-underline"
				>
					🎁 Claim Serakki Mini
				</Button>
			</Section>
			<Text className="m-0 mt-6 mb-2 text-center text-sm leading-[22px] font-bold">
				Mini travels with you.
			</Text>
			<Text className="m-0 mb-3 text-center text-sm leading-[22px] text-muted-paper">
				Download a copy for your computer. Once it’s installed, the internet can take the
				day off.
			</Text>
			<Text className="m-0 text-center text-sm leading-[22px]">
				{miniDownloadPlatforms.map((platform, index) => (
					<span key={platform.id}>
						{index === 0 ? null : " · "}
						<Link
							href={platform.href}
							className="font-bold text-link-paper underline"
						>
							{platform.name === "Mac" ? "macOS" : platform.name}
						</Link>
					</span>
				))}
			</Text>
			<Hr className="my-7 border-border-paper" />
			<Heading
				as="h2"
				className="m-0 mb-3 text-[26px] leading-8 font-bold tracking-[-0.5px]"
			>
				Beyond Mini
			</Heading>
			<Text className="m-0 mb-3 text-base leading-[26px]">
				There’s premium content, too: the full Serakki brings dungeons, rare discoveries and
				more combinations. Studio comes with it, so you can make worlds with your own rules.
			</Text>
			<Text className="m-0 text-sm leading-[22px]">
				<Link
					href={fullGameUrl}
					className="font-bold text-link-paper underline"
				>
					Discover the full Serakki →
				</Link>
			</Text>
			<Hr className="my-7 border-border-paper" />
			<Text className="m-0 mb-2 text-sm leading-[22px] font-bold">
				Some very official loot.
			</Text>
			<Text className="m-0 text-xs leading-5 text-muted-paper">
				I’ve attached the Terms of Service, application license and Privacy Policy. Your own
				copies, so you don’t have to go digging for them later.
			</Text>
		</AccountMailLayout>
	);
}

export const renderWelcomeMailFx = Effect.fn("renderWelcomeMailFx")(
	(props: {
		readonly name: string;
		readonly email: string;
		readonly origin: string;
		readonly artworkUrl?: string;
	}) =>
		Effect.tryPromise({
			try: async (): Promise<MailContent> => {
				const html = await render(
					<WelcomeEmail
						name={props.name}
						email={props.email}
						dashboardUrl={new URL(WelcomeMailLinks.dashboard, props.origin).href}
						fullGameUrl={new URL(WelcomeMailLinks.fullGame, props.origin).href}
						artworkUrl={props.artworkUrl}
					/>,
				);
				return {
					subject: `Make yourself at home — ${props.name}`,
					html,
					text: toPlainText(html, {
						wordwrap: false,
					}),
					attachments: LegalMailAttachments,
				};
			},
			catch: () =>
				new MailError({
					reason: "unavailable",
				}),
		}),
);
