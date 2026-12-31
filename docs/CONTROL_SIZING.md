# Control Sizing Guidelines

Use this reference when adding or updating interactive controls so they stay visually aligned across forms, hero, navbar, and search. Radii are intentionally modest (6px `rounded-lg` token) to keep surfaces squared-off.

## Default Control Recipe
- Container: `flex w-full rounded-lg border border-border-subtle bg-bg-surface` (or contextual surface tint) + `text-sm text-text-primary shadow-surface transition-colors`
- Padding: **`px-md py-sm`** for inputs, select tags, combobox rows, buttons (default size)
- Radius: `rounded-lg` (6px token)
- Gaps: `gap-sm` when aligning icons/labels inside controls; `space-y-sm` for stacked form groups
- Focus: `focus-visible:ring-2 focus-visible:ring-border-focus focus-visible:ring-offset-2 focus-visible:ring-offset-bg-surface` and `focus-visible:border-border-focus`

## Buttons
- Default size only (no `size="sm"`/`"lg"`) for navbar, hero, search bar, and forms to keep heights consistent.
- Icon-only buttons: use the existing `icon` size variant if needed; otherwise keep default.
- The `xs` button size sets `text-caption leading-none` (13px text and line height), `px-xs py-3xs`, `gap-3xs`, `size-xs` icons and a minimum height of `min-h-md` (24px). Source links on part cards use `size="xs"` with `px-2xs` to leave more room for the licence (#597).

## Inputs & Textareas
- Inputs use the default recipe above (`px-md py-sm`).
- Textareas: mirror input styling; adjust only `rows` or vertical padding if needed.

## Combobox
- Built on the shadcn `Command` (cmdk) and `Popover` (Radix) components (#484).
- Input field: inherits Input styles.
- Dropdown rows (options, empty state, create row): `px-md py-2xs text-sm font-medium`, separated by `border-border-subtle`.
- Dropdown surface: `PopoverContent` with `rounded-lg border border-border-subtle bg-bg-surface shadow-none`, as wide as the field and 16px below it.

## Select Elements (plain `<select>`)
- Match inputs: `rounded-lg border border-border-subtle px-md py-sm text-sm shadow-surface transition-colors`.
- Clip the selected label with `truncate`: in WebKit on iOS, a label wider than the field otherwise widens the page's scrollable area (#218). `NativeSelect` applies it.

## File Uploader
- Surface: `rounded-lg border border-dashed border-border-subtle bg-bg-surface p-lg text-center shadow-surface transition-colors`.
- States: drag-over uses action tint; disabled should reduce opacity and block pointer events.

## Navbar & Hero
- Navbar auth / "Publish a part" / logout buttons: default button size.
- Hero: holds only the global search bar (input + attached submit button), which follows the input recipe and the default button size.

## Quick Checklist for New Controls
- [ ] Use `px-md py-sm` and `rounded-lg` for touch targets.
- [ ] Keep text at `text-sm` unless a larger heading is intended.
- [ ] Apply `gap-sm` for inline icon/label spacing.
- [ ] Use default button size unless an icon-only or compact chip is needed.
- [ ] Ensure focus ring matches inputs/buttons (`ring-border-focus`).

## Examples
- Input: `className="flex w-full rounded-lg border border-border-subtle bg-bg-surface px-md py-sm text-sm ... focus-visible:ring-2 focus-visible:ring-border-focus ..."`
- Button: `<Button className="bg-action-primary text-text-inverse shadow-raised hover:bg-action-primaryHover border-transparent">Label</Button>`
- Combobox option row: `CommandItem` with `className="rounded-none border-b border-border-subtle px-md py-2xs font-medium ..."`
- Select: `className="flex w-full rounded-lg border border-border-subtle bg-bg-surface px-md py-sm text-sm ..."`
