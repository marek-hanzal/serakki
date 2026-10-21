import { createAccountMailDocumentFn } from "./createAccountMailDocumentFn.ts";

/** Registration confirmation stays useful whether Mini has already been claimed or not. */
// @PLAYTEST Review the phase-specific greeting, free-access promise and legal links before Early Access.
export const createWelcomeMailDocumentFn = (): string =>
	createAccountMailDocumentFn({
		name: "{{=it.name}}",
		email: "{{=it.email}}",
		title: "Make yourself",
		emphasis: "at home.",
		preview:
			"Your Serakki account is ready. Your registration confirmation and legal documents are inside.",
		content: `
			<mj-text padding="0 0 24px">You’re in. Your Serakki account is ready. Thanks for being part of the playtest.</mj-text>
			<mj-text padding="0 0 12px"><h2 style="margin:0;font-size:28px;line-height:32px;font-weight:700;letter-spacing:-0.5px;">A world of discoveries.</h2></mj-text>
			<mj-text padding="0 0 16px">Serakki Mini is an interactive discovery game in a compact world with a story of its own. Follow your curiosity, uncover recipes and see where one discovery takes you.</mj-text>
			<mj-text padding="0 0 24px">Serakki Hub is your home for the games and tools available to your account. You can return to your worlds, manage your profile and explore what’s available whenever you like.</mj-text>
			<mj-button css-class="account-action" href="{{=it.dashboardUrl}}" background-color="#f39ecc" color="#28192e" border-bottom="6px solid #a54278" border-radius="18px 18px 30px 18px" font-size="20px" font-weight="750" line-height="26px" inner-padding="18px 20px" padding="0 0 6px" text-align="left" width="100%">
				Open Serakki Hub <span style="float:right;font-size:28px;line-height:26px;">&#8594;</span>
			</mj-button>
			<mj-divider padding="28px 0" />
			<mj-text padding="0 0 8px" font-size="14px" line-height="22px" font-weight="700">Some very official loot.</mj-text>
			<mj-text padding="0 0 12px" font-size="12px" line-height="20px">This confirms your registration for {{=it.email}}. The playtest is free; registration does not place a paid order or start a subscription.</mj-text>
			<mj-text padding="0 0 12px" font-size="12px" line-height="20px">I’ve attached the Terms of Service, application license, Playtest Terms and Privacy Policy supplied with your registration. Keep this message and the files as your own copies, so you don’t have to go digging for them later.</mj-text>
			<mj-text font-size="12px" line-height="20px" color="#685969">The Playtest Terms explain the temporary access and planned account deletion before Early Access. If you need help, write to support@serakki.dev.</mj-text>
		`,
	});
