/** Shared name-casing helpers — every template needs the same conversions. */

export function toPascalCase(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9]+(.)?/g, (_match, char: string | undefined) =>
      char ? char.toUpperCase() : "",
    )
    .replace(/^./, (char) => char.toUpperCase());
}

export function toKebabCase(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .toLowerCase()
    .replace(/^-+|-+$/g, "");
}

export function toCamelCase(name: string): string {
  const pascal = toPascalCase(name);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}
