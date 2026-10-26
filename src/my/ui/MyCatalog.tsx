import { Gamepad2, LockKeyhole, Play } from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import type { PropsWithChildren } from "react";
import { ArtworkCard } from "~/ui/ui/ArtworkCard";
import { ArtworkCardLink } from "~/ui/ui/ArtworkCardLink";
import { LinkButton } from "~/ui/ui/LinkButton";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import type { useMyCatalogController } from "./useMyCatalogController";

/** CDN metadata owns each card; exact Features select navigation, never its visibility. */
export function MyCatalog({
	controller,
	children,
}: PropsWithChildren<{
	readonly controller: useMyCatalogController.Output;
}>) {
	const language = useAtomValue(GameLanguageAtom);
	return (
		<div data-ui="MyGameCatalog">
			{controller.ownership === "error" ? (
				<p
					className="mb-4 text-error"
					data-ui="MyLicenseError"
				>
					Your licenses couldn’t be verified. Try again.
				</p>
			) : null}
			{controller.errors.length > 0 || controller.refreshFailed ? (
				<p
					className="mb-4 text-error"
					data-ui="MyCatalogError"
				>
					Some worlds couldn’t be loaded. Try again.
				</p>
			) : null}
			{controller.errors.length > 0 ||
			controller.refreshFailed ||
			controller.ownership === "error" ? (
				<LinkButton
					data-action="retry loading game catalog"
					onClick={controller.retryFn}
					disabled={controller.retryBlocked}
					className="mb-4"
				>
					Try again
				</LinkButton>
			) : null}
			<div
				className="grid grid-cols-3 gap-5"
				data-ui="MyCatalogGrid"
			>
				{controller.games.map(({ pack, playable }) => {
					const content = {
						label:
							(language === "en" ? undefined : pack.titleTranslations?.[language]) ??
							pack.title,
						"data-ui-catalog-url": pack.catalogUrl,
						"data-ui-project-id": pack.projectId,
						...readDataUiFn({
							dataUi: "MySerapackCard",
							state: {
								playable,
								disabled: controller.navigationBlocked,
							},
						}),
						cornerEnd: playable ? undefined : (
							<LockKeyhole className="size-5 text-subtle" />
						),
						artwork: (
							<span className="relative isolate grid h-48 w-full place-items-center">
								{pack.coverUrl === undefined ? (
									<Gamepad2 className="size-20 text-foreground" />
								) : (
									<img
										src={pack.coverUrl}
										alt=""
										draggable={false}
										loading="lazy"
										className="size-48 object-contain drop-shadow-artwork"
									/>
								)}
								{playable ? (
									<span className="pointer-events-none absolute z-10 size-20">
										<Play
											className="absolute inset-0 size-full translate-x-0.5 translate-y-0.5 fill-current text-foreground/20 transition-colors duration-180 group-hover:text-foreground"
											strokeWidth={1.25}
										/>
										<Play
											className="absolute inset-0 size-full fill-current text-accent/20 transition-colors duration-180 group-hover:text-accent"
											strokeWidth={1.25}
										/>
									</span>
								) : null}
							</span>
						),
					};
					return playable ? (
						<ArtworkCardLink
							key={`${pack.catalogUrl}\0${pack.projectId}`}
							{...content}
							data-action={`play serapack ${pack.projectId}`}
							to="/my/game/$packageId/board"
							params={{
								packageId: pack.projectId,
							}}
							search={{}}
							preload={false}
							onClick={(event) => {
								if (!controller.readNavigationAdmittedFn()) event.preventDefault();
							}}
							className="hover:border-accent data-[ui-disabled=true]:cursor-not-allowed data-[ui-disabled=true]:opacity-60"
						/>
					) : (
						<ArtworkCard
							key={`${pack.catalogUrl}\0${pack.projectId}`}
							{...content}
						/>
					);
				})}
				{children}
			</div>
		</div>
	);
}
