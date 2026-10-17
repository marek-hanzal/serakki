import { escapeMailMarkupFn } from "./escapeMailMarkupFn.ts";

/** The optional artwork adds no layout; all critical content stays on opaque paper. */
export const createAccountMailDocumentFn = ({
	name,
	email,
	preview,
	title,
	emphasis,
	variant,
	content,
}: createAccountMailDocumentFn.Props): string => {
	const background = `{{ if (it.artworkCssUrl) { }}background-image: linear-gradient(90deg, #1c1223 0%, rgba(28,18,35,0.92) 30%, rgba(28,18,35,0.25) 65%, rgba(28,18,35,0.05) 100%), url('{{~ it.artworkCssUrl }}');
				background-repeat: no-repeat;
				background-position: ${variant === "auth" ? "center, calc(50% + 210px) 12px" : "center, calc(50% + 235px) 32px"};
				background-size: ${variant === "auth" ? "100% 100%, 660px 660px" : "100% 100%, 720px 720px"};{{ } }}`;

	return `<mjml lang="en">
		<mj-head>
			<mj-raw><meta name="color-scheme" content="light" /></mj-raw>
			<mj-preview><span data-skip-in-text="true">${escapeMailMarkupFn(preview)}</span></mj-preview>
			<mj-attributes>
				<mj-all font-family="Avenir Next, Avenir, Segoe UI, Arial, sans-serif" />
				<mj-text padding="0" font-size="16px" line-height="26px" color="#28192e" />
				<mj-button padding="0" inner-padding="16px 24px" border-radius="8px" background-color="#f39ecc" color="#28192e" font-size="16px" line-height="22px" font-weight="700" />
				<mj-divider padding="24px 0" border-color="#d0c7cc" border-width="1px" />
			</mj-attributes>
			<mj-style>
				body { margin: 0; }
				.account-canvas > div { ${background} }
			</mj-style>
		</mj-head>
		<mj-body width="584px" background-color="#1c1223" css-class="account-canvas">
			<mj-wrapper padding="32px 12px">
				<mj-section padding="0 24px 24px">
					<mj-column>
						<mj-text color="#f7f0e4" font-size="30px" line-height="38px" font-weight="700" letter-spacing="-1px">
							${escapeMailMarkupFn(name)} <span style="font-size:22px;color:#f39ecc;">✦</span>
						</mj-text>
					</mj-column>
				</mj-section>
				<mj-section padding="0 24px 32px">
					<mj-column>
						<mj-text color="#f7f0e4">
							<h1 style="margin:0;font-size:44px;line-height:46px;font-weight:700;letter-spacing:-1.5px;text-shadow:0 2px 16px #1c1223;">${escapeMailMarkupFn(title)}<br /><span style="color:#f39ecc;">${escapeMailMarkupFn(emphasis)}</span></h1>
						</mj-text>
					</mj-column>
				</mj-section>
				<mj-section padding="36px 24px 28px" background-color="#f7f0e4" border-radius="32px 8px 32px 8px">
					<mj-column>${content}</mj-column>
				</mj-section>
				<mj-section padding="20px 24px 0">
					<mj-column>
						<mj-text color="#c9bacb" align="center" font-size="11px" line-height="18px">
							For <span style="word-break:break-all;">${escapeMailMarkupFn(email)}</span> · From Marek Hanzal.
						</mj-text>
					</mj-column>
				</mj-section>
			</mj-wrapper>
		</mj-body>
	</mjml>`;
};

export namespace createAccountMailDocumentFn {
	export interface Props {
		readonly name: string;
		readonly email: string;
		readonly preview: string;
		readonly title: string;
		readonly emphasis: string;
		readonly variant: "auth" | "welcome";
		/** Trusted, owner-authored MJML whose dynamic values are already escaped. */
		readonly content: string;
	}
}
