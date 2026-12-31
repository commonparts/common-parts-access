import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-sm whitespace-nowrap rounded-lg border border-transparent text-sm font-regular transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-border-focus focus-visible:ring-offset-2 focus-visible:ring-offset-bg-surface disabled:pointer-events-none disabled:text-text-disabled shadow-none [&_svg]:pointer-events-none [&_svg]:size-md [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-action-primary text-text-inverse hover:bg-action-primaryHover active:bg-action-primaryActive",
        secondary:
          "bg-bg-subtle text-text-primary border-border-subtle hover:bg-bg-hover",
        outline:
          "border-border-default bg-transparent text-text-primary hover:bg-bg-hover",
        ghost: "text-text-secondary hover:text-text-primary",
        link: "text-text-link hover:text-text-link",
      },
      size: {
        default: "px-sm py-2xs",
        xs: "min-h-md px-xs py-3xs gap-3xs text-caption leading-none [&_svg]:size-xs",
        sm: "px-sm py-2xs text-sm",
        lg: "px-lg py-sm text-base",
        icon: "size-xl",
      },
    },
    compoundVariants: [
      {
        variant: ["default", "secondary", "outline"],
        className: "disabled:bg-bg-disabled disabled:border-border-subtle",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button };
