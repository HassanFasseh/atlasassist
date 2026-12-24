import { Theme, type ThemeProps } from "@chakra-ui/react";

/** A light panel laid over the mountains; it stays light in night mode so text is easy to read. */
export function Sheet(props: ThemeProps) {
  return <Theme appearance="light" bg="surface" color="text" borderRadius="1.375rem" px={{ base: "1.25rem", md: "1.875rem" }} py={{ base: "1.25rem", md: "1.625rem" }} {...props} />;
}
