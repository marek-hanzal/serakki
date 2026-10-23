import { ArrowLeft, ArrowRight, LoaderCircle, PencilRuler, Sparkles } from "lucide-react";
import { useId } from "react";
import { match } from "ts-pattern";
import { readWebsiteImageSourceFn } from "~/site-playground/fn/readWebsiteImageSourceFn";
import { useGamePreviewController } from "~/game-selector/ui/useGamePreviewController";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { MyGameLayout } from "./MyGameLayout";
import { useMyStudioNewController } from "./useMyStudioNewController";

export function MyStudioNew() {
	const inputId = useId();
	const controller = useMyStudioNewController();
	const artwork = useGamePreviewController({
		iconUrl: readWebsiteImageSourceFn("world-workshop-portal"),
	});
	return (
		<MyGameLayout
			edition="studio"
			contentClassName="block py-12"
			back={
				<LinkButtonLink
					data-action="return to studio home"
					to="/my/studio/home"
					preload={false}
					disabled={controller.pending}
					onClick={controller.cancelFn}
					className="inline-flex items-center gap-2 justify-self-start text-sm"
				>
					<ArrowLeft className="size-4" /> Workshop
				</LinkButtonLink>
			}
		>
			<section
				className="w-full"
				data-ui="MyStudioNew"
			>
				<div className="grid grid-cols-[0.9fr_1.1fr] items-center gap-12">
					<div className="relative isolate">
						<h1 className="text-5xl font-bold tracking-tight">
							A world
							<br />
							<span className="italic text-accent">starts here.</span>
						</h1>
						<div className="relative mt-4 grid h-88 place-items-center">
							<div className="pointer-events-none absolute -z-1 size-64 rounded-full bg-accent/15 blur-3xl" />
							<Sparkles
								className="absolute right-8 top-5 size-7 rotate-12 text-accent/65"
								strokeWidth={1.25}
							/>
							{artwork.status === "image" ? (
								<MediaImage
									key={artwork.key}
									src={artwork.url}
									onFailureFn={artwork.onFailureFn}
									alt=""
									draggable={false}
									className="size-88 -rotate-3 object-contain drop-shadow-artwork"
								/>
							) : (
								<PencilRuler
									className="size-40 -rotate-6 text-accent"
									strokeWidth={1}
								/>
							)}
						</div>
					</div>
					<form
						className="rounded-[32px_88px_32px_32px] bg-paper p-10 text-ink shadow-panel"
						data-ui="MyStudioNewForm"
						onSubmit={controller.submitFn}
					>
						<h2 className="text-3xl font-bold tracking-tight">Your next what if.</h2>
						<p className="mt-3 text-sm leading-relaxed text-muted-paper">
							Pick an ID for your project. The rest is yours to invent.
						</p>
						<label
							htmlFor={inputId}
							className="mt-8 mb-2 block text-sm font-semibold"
						>
							Project ID
						</label>
						<input
							id={inputId}
							name="projectId"
							type="text"
							value={controller.projectId}
							onChange={(event) =>
								controller.changeProjectIdFn(event.currentTarget.value)
							}
							placeholder="my-fantasy-game"
							autoComplete="off"
							spellCheck={false}
							disabled={controller.pending || controller.created}
							{...readDataUiFn({
								dataUi: "StudioProjectId",
								state: {
									invalid: controller.fieldError !== undefined,
								},
							})}
							className="h-14 w-full rounded-xl border border-border-paper bg-input-paper px-4 text-base text-ink placeholder:text-muted-paper focus:border-accent focus:outline-none data-[ui-invalid=true]:border-danger"
						/>
						<p className="mt-2 text-xs leading-relaxed text-muted-paper">
							Used by builds and saved games. Choose an ID you’ll keep.
						</p>
						{controller.fieldError === undefined ? null : (
							<p className="mt-3 text-sm font-semibold text-ink">
								{controller.fieldError}
							</p>
						)}
						{controller.error === undefined ? null : (
							<p className="mt-3 text-sm font-semibold text-ink">
								{controller.error}
							</p>
						)}
						{controller.created && !controller.pending ? (
							<p className="mt-3 text-sm font-semibold text-ink">
								Project created. Open Studio to continue.
							</p>
						) : null}
						<PrimaryButton
							data-action={
								controller.created ? "open created project" : "create project"
							}
							type="submit"
							disabled={controller.pending}
							cursorIntent={controller.pending ? "progress" : undefined}
							className="mt-8 h-16 w-full justify-between rounded-raised-action px-6 text-lg font-extrabold shadow-raised-action"
						>
							{match(controller)
								.with(
									{
										pending: true,
										created: true,
									},
									() => "Opening Studio…",
								)
								.with(
									{
										pending: true,
									},
									() => "Making room…",
								)
								.with(
									{
										created: true,
									},
									() => "Open Studio",
								)
								.otherwise(() => "Create project")}
							{controller.pending ? (
								<LoaderCircle className="size-6 animate-spin" />
							) : (
								<ArrowRight className="size-6" />
							)}
						</PrimaryButton>
					</form>
				</div>
			</section>
		</MyGameLayout>
	);
}
