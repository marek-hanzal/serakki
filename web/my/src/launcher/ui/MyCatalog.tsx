import { BookOpen, Gamepad2, Gem, Globe2, LoaderCircle, UsersRound } from "lucide-react";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { sectionLinkClassName } from "~/ui/constant/SectionLinkClassName";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ArtworkCard } from "~/ui/ui/ArtworkCard";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Status } from "~/ui/ui/Status";
import { useMyCatalogController } from "./useMyCatalogController";
import type { UserLicenseSchema } from "~/license/schema/UserLicenseSchema";
import { readMyLicenseFn } from "../fn/readMyLicenseFn";
import { match } from "ts-pattern";

const dateFormatter = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});

function CatalogLicense({
	channel,
	grant,
	state,
	now,
}: {
	readonly channel: useMyCatalogController.Channel;
	readonly grant: UserLicenseSchema.Type | undefined;
	readonly state: useMyCatalogController.Output["licenses"]["status"];
	readonly now: number;
}) {
	if (channel === "community") return <span className="block">No license required</span>;
	if (state !== "ready")
		return (
			<span
				className="block"
				{...readDataUiFn({
					dataUi: "MyCatalogLicense",
					state: {
						status: state,
					},
				})}
			>
				{state === "loading" ? "Loading license…" : "License information unavailable"}
			</span>
		);
	const display = readMyLicenseFn(grant, now);
	return (
		<span
			className="block"
			{...readDataUiFn({
				dataUi: "MyCatalogLicense",
				state: {
					status: display.status,
				},
			})}
		>
			<span className="block">
				{match(display.status)
					.with("missing", () => "No license")
					.with("active", () => "Licensed")
					.with("scheduled", () => "Scheduled license")
					.with("expired", () => "Expired license")
					.exhaustive()}
			</span>
			{display.from === null ? null : (
				<span className="block">
					From{" "}
					<time dateTime={display.from.toISOString()}>
						{dateFormatter.format(display.from)}
					</time>
				</span>
			)}
			{display.to === null ? null : (
				<span className="block">
					Until{" "}
					<time dateTime={display.to.toISOString()}>
						{dateFormatter.format(display.to)}
					</time>
				</span>
			)}
		</span>
	);
}

const channels = [
	{
		value: "premium",
		label: "Premium",
		icon: Gem,
	},
	{
		value: "public",
		label: "Free",
		icon: Globe2,
	},
	{
		value: "community",
		label: "Community",
		icon: UsersRound,
	},
] as const;

/** Displays source metadata as discovered; access and claims remain separate from discovery. */
export const MyCatalog = (props: useMyCatalogController.Props) => {
	const controller = useMyCatalogController(props);
	const games = controller.sources.flatMap((source) =>
		source.status === "ready" && source.catalog.channel === controller.channel
			? source.catalog.games.map((game) => ({
					...game,
					catalogUrl: source.catalog.url,
				}))
			: [],
	);
	const errors = controller.sources.filter((source) => source.status === "error");
	const loading = controller.sources.some((source) => source.status === "loading");
	const grants = new Map(
		controller.licenses.status === "ready"
			? controller.licenses.grants.map(
					(grant) =>
						[
							grant.license,
							grant,
						] as const,
				)
			: [],
	);
	return (
		<EditorSectionPage
			contentClassName="data-[ui-content-mode=scroll]:pb-3"
			header={
				<EditorSectionNavigation
					title={<h1 className="text-base font-semibold">Game catalog</h1>}
					action={<LinkButton onClick={controller.retryFn}>Refresh</LinkButton>}
				/>
			}
			secondaryNavigation={
				<EditorSectionBar>
					{channels.map(({ value, label, icon: Icon }) => (
						<LinkButton
							key={value}
							className={`${sectionLinkClassName} gap-1.5`}
							onClick={() => controller.onChannelChangeFn(value)}
							{...readDataUiFn({
								dataUi: "MyCatalogTab",
								state: {
									selected: controller.channel === value,
									channel: value,
								},
							})}
						>
							<Icon className="size-4 shrink-0" />
							{label}
						</LinkButton>
					))}
				</EditorSectionBar>
			}
		>
			<div data-ui="MyGameCatalog">
				{errors.length === 0 ? null : (
					<div
						className="mb-3 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm"
						data-ui="MyCatalogError"
					>
						<p>
							Some collections couldn’t be loaded. The available games are shown
							below.
						</p>
						<ul className="my-2 text-muted">
							{errors.map((source) => (
								<li key={source.url}>{source.url}</li>
							))}
						</ul>
						<LinkButton
							onClick={controller.retryFn}
							data-ui="MyCatalogRetry"
						>
							Try again
						</LinkButton>
					</div>
				)}
				{games.length === 0 ? (
					<Status
						dataUi="MyCatalogStatus"
						icon={loading ? LoaderCircle : BookOpen}
						iconSpin={loading}
						size="large"
						variant="flat"
						title={loading ? "Loading games…" : "No games to show"}
						description={
							errors.length > 0
								? "Refresh the catalog to retry the unavailable collections."
								: undefined
						}
					/>
				) : (
					<div
						className="grid grid-cols-3 gap-3"
						data-ui="MyCatalogGrid"
					>
						{games.map((game) => (
							<ArtworkCard
								key={`${game.catalogUrl}\0${game.projectId}`}
								data-ui-catalog-url={game.catalogUrl}
								data-ui-project-id={game.projectId}
								label={game.title}
								description={
									<>
										<span className="block">
											{game.runtime === "mini" ? "Serakki Mini" : "Serakki"} ·{" "}
											{game.version}
										</span>
										<CatalogLicense
											channel={controller.channel}
											grant={grants.get(game.projectId)}
											state={controller.licenses.status}
											now={controller.now}
										/>
									</>
								}
								artwork={
									<span className="relative grid aspect-square w-66 max-w-full place-items-center">
										{game.coverUrl === undefined ? (
											<Gamepad2 className="size-12 text-subtle" />
										) : (
											<img
												src={game.coverUrl}
												alt=""
												className="absolute inset-0 size-full object-contain"
												draggable={false}
												loading="lazy"
											/>
										)}
									</span>
								}
							/>
						))}
					</div>
				)}
			</div>
		</EditorSectionPage>
	);
};
