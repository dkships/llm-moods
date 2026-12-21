import type { ElementType, ReactNode, ComponentPropsWithoutRef } from "react";

const sizeClasses = {
  default: "rounded-lg p-5 sm:p-6", // standard card
  compact: "rounded-lg p-5", // chatter rows, dense rows
  bare: "rounded-lg", // wrappers that own their own padding
} as const;

export type SurfaceSize = keyof typeof sizeClasses;

type SurfaceOwnProps<T extends ElementType> = {
  as?: T;
  size?: SurfaceSize;
  elevation?: "none" | "card" | "lift";
  className?: string;
  children?: ReactNode;
};

type SurfaceProps<T extends ElementType> = SurfaceOwnProps<T> &
  Omit<ComponentPropsWithoutRef<T>, keyof SurfaceOwnProps<T>>;

function Surface<T extends ElementType = "div">({
  as,
  size = "default",
  elevation = "card",
  className,
  children,
  ...rest
}: SurfaceProps<T>) {
  const Component = (as ?? "div") as ElementType;
  const classes = [
    "border border-border bg-card",
    sizeClasses[size],
    elevation === "lift" && "surface-lift",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <Component className={classes} {...rest}>
      {children}
    </Component>
  );
}

export default Surface;
