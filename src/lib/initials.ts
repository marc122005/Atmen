/** The invisible character between them keeps two Arabic letters from joining into one shape. */
export const getInitials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("‌");
