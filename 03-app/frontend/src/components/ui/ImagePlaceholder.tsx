import { ImageOff, Package } from "lucide-react";

export interface ImagePlaceholderProps {
  icon?: "image" | "package";
  iconClassName?: string;
  className?: string;
  label?: string;
}

export function ImagePlaceholder({
  icon = "image",
  iconClassName = "h-6 w-6",
  className = "",
  label = "Foto belum tersedia",
}: ImagePlaceholderProps) {
  const Icon = icon === "package" ? Package : ImageOff;

  return (
    <div
      role="img"
      aria-label={label}
      className={[
        "flex h-full w-full items-center justify-center bg-[#F7F5F3] text-[#9E9698]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <Icon className={iconClassName} aria-hidden="true" />
    </div>
  );
}
