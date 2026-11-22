import { match } from "ts-pattern";
import type { TutorialPage as Page } from "~/game-onboarding/type/TutorialPage";
import { TutorialExample } from "~/game-onboarding/ui/TutorialExample";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";

const Lines = ({ keys }: { readonly keys: readonly string[] }) => {
	const { translate } = useGameTranslation();
	return keys.map((key, index) => (
		<span key={key}>
			{index > 0 && <br />}
			{translate(key)}
		</span>
	));
};

/** Renders one TutorialPages entry: its intro, then its examples in the layout it declares. */
export const TutorialPage = ({ page }: { readonly page: Page }) => (
	<>
		<p className="mt-2 max-w-[700px] text-base leading-6 text-muted">
			<Lines keys={page.intro} />
		</p>
		{match(page)
			.with(
				{
					layout: "pair",
				},
				({ layout, examples }) => (
					<div className="mt-6 grid grid-cols-2 gap-5">
						{examples.map((example) => (
							<TutorialExample
								key={example.spaceUids[0]}
								layout={layout}
								example={example}
							/>
						))}
					</div>
				),
			)
			.with(
				{
					layout: "production",
				},
				({ layout, example }) => (
					<TutorialExample
						layout={layout}
						example={example}
					/>
				),
			)
			.with(
				{
					layout: "portal",
				},
				({ layout, example, note }) => (
					<>
						<div
							className="mx-auto mt-6 w-[560px]"
							data-ui="TutorialPortalExample"
						>
							<TutorialExample
								layout={layout}
								example={example}
							/>
						</div>
						<p
							className="mx-auto mt-4 w-[560px] text-sm leading-6 text-subtle"
							data-ui="TutorialSpaceCadence"
						>
							<Lines keys={note} />
						</p>
					</>
				),
			)
			.exhaustive()}
	</>
);
