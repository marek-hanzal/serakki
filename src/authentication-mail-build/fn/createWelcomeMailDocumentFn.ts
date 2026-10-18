import { createMiniDownloadPlatformsFn } from "../../site-download/config/miniDownloadPlatforms.ts";
import { createAccountMailDocumentFn } from "./createAccountMailDocumentFn.ts";
import { escapeMailMarkupFn } from "./escapeMailMarkupFn.ts";

export const createWelcomeMailDocumentFn = (publicOrigin?: string): string => {
	const downloads = createMiniDownloadPlatformsFn(publicOrigin)
		.map(
			(platform) =>
				`<a href="${escapeMailMarkupFn(platform.href)}" style="font-weight:700;color:#825275;text-decoration:underline;">${escapeMailMarkupFn(platform.name === "Mac" ? "macOS" : platform.name)}</a>`,
		)
		.join(" · ");
	return createAccountMailDocumentFn({
		name: "{{=it.name}}",
		email: "{{=it.email}}",
		title: "Make yourself",
		emphasis: "at home.",
		preview: "You’re in. Serakki Mini is my welcome gift to you.",
		variant: "welcome",
		content: `
			<mj-text padding="0 0 24px">You’re in. Thanks for giving Serakki a try. I’ve got something for you.</mj-text>
			<mj-text padding="0 0 12px"><h2 style="margin:0;font-size:28px;line-height:32px;font-weight:700;letter-spacing:-0.5px;">Your first world is on me.</h2></mj-text>
			<mj-text padding="0 0 24px">Meet Serakki Mini: an interactive discovery game in a compact world with a story of its own.</mj-text>
			<mj-text><div style="border-radius:12px;background-color:#efe3ed;"><p style="margin:0;padding:16px 20px 8px;font-weight:700;line-height:24px;">It starts with “just five minutes.”</p><p style="margin:0;padding:0 20px 16px;font-size:14px;line-height:22px;">Claim Mini for free in Serakki Hub. One recipe leads to another, and suddenly you’ve got a whole list of things you want to try.</p></div></mj-text>
			<mj-button padding="24px 0 0" href="{{=it.dashboardUrl}}">🎁 Claim Serakki Mini</mj-button>
			<mj-text padding="24px 0 8px" align="center" font-size="14px" line-height="22px" font-weight="700">Mini travels with you.</mj-text>
			<mj-text padding="0 0 12px" align="center" font-size="14px" line-height="22px" color="#685969">Download a copy for your computer. Once it’s installed, the internet can take the day off.</mj-text>
			<mj-text align="center" font-size="14px" line-height="22px">${downloads}</mj-text>
			<mj-divider padding="28px 0" />
			<mj-text padding="0 0 12px"><h2 style="margin:0;font-size:26px;line-height:32px;font-weight:700;letter-spacing:-0.5px;">Beyond Mini</h2></mj-text>
			<mj-text padding="0 0 12px">There’s premium content, too: the full Serakki brings dungeons, rare discoveries and more combinations. Studio comes with it, so you can make worlds with your own rules.</mj-text>
			<mj-text font-size="14px" line-height="22px"><a href="{{=it.fullGameUrl}}" style="font-weight:700;color:#825275;text-decoration:underline;">Discover the full Serakki →</a></mj-text>
			<mj-divider padding="28px 0" />
			<mj-text padding="0 0 8px" font-size="14px" line-height="22px" font-weight="700">Some very official loot.</mj-text>
			<mj-text font-size="12px" line-height="20px" color="#685969">I’ve attached the Terms of Service, application license and Privacy Policy. Your own copies, so you don’t have to go digging for them later.</mj-text>
		`,
	});
};
