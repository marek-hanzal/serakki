import { createAccountMailDocumentFn } from "./createAccountMailDocumentFn.ts";
import { EmailOtp } from "../../authentication/constant/EmailOtp.ts";

export const createAuthMailDocumentFn = (): string =>
	createAccountMailDocumentFn({
		name: "{{=it.name}}",
		email: "{{=it.email}}",
		title: "Your next",
		emphasis: "what if?",
		preview: `Your Serakki code. It expires in ${EmailOtp.expires / 60} minutes.`,
		variant: "auth",
		content: `
		<mj-text padding="0 0 24px">Enter this code on the Serakki page where you requested it. You can read this email on any device.</mj-text>
		<mj-text align="center" font-size="40px" font-weight="700" letter-spacing="8px" padding="12px 0 28px">{{=it.otp}}</mj-text>
		<mj-text padding="0" align="center" font-size="14px" line-height="22px" color="#685969">Your code expires in ${EmailOtp.expires / 60} minutes and can only be used once. Never share it with anyone.</mj-text>
		<mj-text padding="12px 0 0" align="center" font-size="12px" line-height="20px" color="#685969">If you didn’t ask for this email, just ignore it.</mj-text>
	`,
	});
