import type { ComponentProps } from "react";
import { useMediaImageController } from "./useMediaImageController";

interface Props
	extends Omit<ComponentProps<"img">, "src" | "ref" | "onError">,
		useMediaImageController.Props {}

/** Renewable sources retain their own mounted load owner; plain URLs use the native image directly. */
const SignedMediaImage = ({ src, onFailureFn, ...props }: Props) => {
	const { imageRef } = useMediaImageController({
		src,
		onFailureFn,
	});
	return (
		<img
			{...props}
			ref={imageRef}
		/>
	);
};

export const MediaImage = ({ src, onFailureFn, ...props }: Props) =>
	typeof src === "string" ? (
		<img
			{...props}
			src={src}
			onError={onFailureFn}
		/>
	) : (
		<SignedMediaImage
			{...props}
			src={src}
			onFailureFn={onFailureFn}
		/>
	);
