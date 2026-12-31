import type { ComponentProps } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { SourceLink } from "./source-link"

const PLATFORM_ICON_CLASSES = new Map([
  ["printables", "[&>svg]:text-platform-printables"],
  ["thingiverse", "[&>svg]:text-platform-thingiverse"],
  ["cults3d", "[&>svg]:text-platform-cults3d"],
  ["github", "[&>svg]:text-platform-github"],
])

interface SourcePlatformLinkProps extends Omit<ComponentProps<typeof SourceLink>, "context"> {
  platformSlug: string | null
}

export function SourcePlatformLink({ platformSlug, className, ...props }: SourcePlatformLinkProps) {
  return (
    <Button
      asChild
      size="xs"
      variant="secondary"
      className={cn(
        "min-w-0 px-2xs font-medium hover:bg-bg-subtle [&:hover>span]:underline",
        platformSlug && PLATFORM_ICON_CLASSES.get(platformSlug),
        className,
      )}
    >
      <SourceLink {...props} context="card" />
    </Button>
  )
}
