/** Shared dialog and menu paint; each surface retains its own geometry, motion and admission. */
export const ModalStyle = {
	backdrop: "bg-modal-backdrop",
	panel: "rounded-modal border-[length:var(--ak-modal-border-width)] border-modal-frame bg-modal text-foreground shadow-modal",
} as const;
