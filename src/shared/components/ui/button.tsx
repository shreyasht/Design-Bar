import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";

const buttonVariants = cva("ui-button", {
  variants: {
    variant: {
      default: "ui-button--default",
      destructive: "ui-button--destructive",
      outline: "ui-button--outline",
      secondary: "ui-button--secondary",
      ghost: "ui-button--ghost",
    },
    size: {
      default: "ui-button--size-default",
      sm: "ui-button--size-sm",
      icon: "ui-button--size-icon",
    },
  },
  defaultVariants: {
    variant: "default",
    size: "default",
  },
});

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

function cx(base: string, className?: string) {
  return className ? `${base} ${className}` : base;
}

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cx(buttonVariants({ variant, size }), className)} {...props} />;
}

