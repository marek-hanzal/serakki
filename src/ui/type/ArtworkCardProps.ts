import type { ReactNode } from "react";

export interface ArtworkCardProps {
	readonly artwork: ReactNode;
	readonly corner?: ReactNode;
	readonly cornerEnd?: ReactNode;
	readonly label: string;
	readonly description?: ReactNode;
	readonly details?: ReactNode;
}
