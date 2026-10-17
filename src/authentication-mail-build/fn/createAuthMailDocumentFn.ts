import { createAccountMailDocumentFn } from "./createAccountMailDocumentFn.ts";

export const createAuthMailDocumentFn = (registration: boolean): string => {
	const action = registration ? "Confirm your email" : "Sign in";
	return createAccountMailDocumentFn({
		name: "{{=it.name}}",
		email: "{{=it.email}}",
		title: registration ? "Your next" : "Welcome",
		emphasis: registration ? "what if?" : "back.",
		preview: `${action} to continue to Serakki. Your link expires in 15 minutes.`,
		variant: "auth",
		content: `
			<mj-text padding="0 0 28px">${registration ? "One more step. Confirm your email to finish creating your Serakki account." : "Here’s your sign-in link. Use it to open your Serakki account."}</mj-text>
			<mj-button href="{{=it.url}}">${action}</mj-button>
			<mj-text padding="24px 0 0" align="center" font-size="14px" line-height="22px" color="#685969">Open this link in any browser. It expires in 15 minutes and can only be used once.</mj-text>
			<mj-text padding="8px 0 0" align="center" font-size="12px" line-height="20px" color="#685969">If you didn’t ask for this email, just ignore it.</mj-text>
			<mj-divider />
			<mj-text font-size="12px" line-height="20px" color="#685969">Button not working? Copy and paste this link into your browser:</mj-text>
			<mj-text padding="8px 0 0" font-size="12px" line-height="20px"><a href="{{=it.url}}" style="word-break:break-all;color:#825275;text-decoration:underline;">{{=it.url}}</a></mj-text>
		`,
	});
};
