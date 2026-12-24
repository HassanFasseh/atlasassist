import { Box, Heading, Text, VStack } from "@chakra-ui/react";
import type { ReactNode } from "react";

interface PageLayoutProps {
  title: string;
  description: string;
  error?: string | null;
  success?: string | null;
  children: ReactNode;
}

/** Shared frame of the Documents, Tickets, and History screens. */
export function PageLayout({ title, description, error, success, children }: PageLayoutProps) {
  return (
    <Box as="main" flex="1" minW="0" minH="0" overflowY="auto" px={{ base: "1.25rem", md: "3rem" }} py={{ base: "1.5rem", md: "3rem" }}>
      <VStack align="stretch" gap="6" maxW="54rem" mx="auto">
        <Box>
          <Heading as="h1" textStyle="display">{title}</Heading>
          <Text mt="3" color="muted" overflowWrap="anywhere">{description}</Text>
        </Box>
        {error && <Box px="4" py="3" borderRadius="xl" bg="surface" role="alert"><Text color="error" fontSize="sm">{error}</Text></Box>}
        {success && <Box px="4" py="3" borderRadius="xl" bg="surface" aria-live="polite"><Text color="success" fontSize="sm">{success}</Text></Box>}
        {children}
      </VStack>
    </Box>
  );
}
