import type { ComponentProps } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { SourceLink } from "./source-link"

const PLATFORM_CLASSES = new Map([
  ["printables", "bg-platform-printables text-platform-printablesText hover:bg-platform-printables"],
  ["thingiverse", "bg-platform-thingiverse text-platform-thingiverseText hover:bg-platform-thingiverse"],
  ["cults3d", "bg-platform-cults3d text-platform-cults3dText hover:bg-platform-cults3d"],
  ["github", "bg-platform-github text-platform-githubText hover:bg-platform-github"],
])

interface SourcePlatformLinkProps extends Omit<ComponentProps<typeof SourceLink>, "context"> {
  platformSlug: string | null
}

export function SourcePlatformLink({ platformSlug, className, ...props }: SourcePlatformLinkProps) {
  const platformClass = platformSlug && PLATFORM_CLASSES.get(platformSlug)

  return (
    <Button
      asChild
      size="xs"
      variant="secondary"
      className={cn(
        "min-w-0 font-medium [&:hover>span]:underline",
        platformClass ? ["border-transparent", platformClass] : "hover:bg-bg-subtle",
        className,
      )}
    >
      <SourceLink {...props} context="card" />
    </Button>
  )
}
