const surface =
	"bg-modal [background-image:var(--ak-modal-lighting)] text-foreground [--ak-subtle:var(--ak-modal-subtle)] shadow-modal";
const frame = "border-[length:var(--ak-modal-border-width)] border-modal-frame";

/** Shared dialog and menu paint; each surface retains its own geometry, motion and admission. */
export const ModalStyle = {
	backdrop: "bg-modal-backdrop",
	surface,
	frame,
	panel: `rounded-modal ${frame} ${surface}`,
} as const;
