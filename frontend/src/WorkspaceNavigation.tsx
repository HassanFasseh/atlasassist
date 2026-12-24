import { Box, Button, Flex, Text } from "@chakra-ui/react";
import { Files, History, LifeBuoy, LogOut, Moon, Sun, Ticket } from "lucide-react";
import type { ReactNode } from "react";

import { useAuth } from "./use-auth";
import { useColorMode } from "./use-color-mode";

export type Workspace = "chat" | "documents" | "tickets" | "history";

const items = [
  { workspace: "chat", label: "Aide", Icon: LifeBuoy },
  { workspace: "documents", label: "Documents", Icon: Files },
  { workspace: "tickets", label: "Tickets", Icon: Ticket },
  { workspace: "history", label: "Historique", Icon: History },
] as const;

function RailButton({ label, isActive = false, onClick, children }: { label: string; isActive?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button
      variant="plain"
      flexDirection="column"
      gap="1"
      w={{ base: "auto", md: "5rem" }}
      flex={{ base: "1", md: "none" }}
      minW="0"
      h="auto"
      px="1"
      py="2.5"
      borderRadius="xl"
      fontSize="xs"
      fontWeight={isActive ? "700" : "500"}
      color={isActive ? "background" : "muted"}
      bg={isActive ? "text" : "transparent"}
      _hover={isActive ? undefined : { bg: "surface", color: "text" }}
      aria-current={isActive ? "page" : undefined}
      onClick={onClick}
    >
      {children}
      {label}
    </Button>
  );
}

function Mark({ width }: { width: string }) {
  return (
    <Box asChild w={width} color="clay.solid" flexShrink="0">
      <svg viewBox="0 0 40 28" fill="currentColor" aria-hidden="true"><path d="M0 28 14 4l7 12 5-8 14 20z" /></svg>
    </Box>
  );
}

export function Brand({ size = "md" }: { size?: "md" | "lg" }) {
  const isLarge = size === "lg";
  return (
    <Flex align="center" gap={isLarge ? "4" : "2"} color="text">
      <Mark width={isLarge ? "3.5rem" : "1.75rem"} />
      <Text fontFamily="heading" fontWeight={isLarge ? "300" : "600"} fontSize={isLarge ? { base: "4xl", md: "6xl" } : "lg"} lineHeight="1">AtlasAssist</Text>
    </Flex>
  );
}

export function ColorModeButton() {
  const { colorMode, toggleColorMode } = useColorMode();
  return colorMode === "light"
    ? <RailButton label="Nuit" onClick={toggleColorMode}><Moon size={20} /></RailButton>
    : <RailButton label="Jour" onClick={toggleColorMode}><Sun size={20} /></RailButton>;
}

export function WorkspaceNavigation({ activeWorkspace, onSelect }: { activeWorkspace: Workspace; onSelect: (workspace: Workspace) => void }) {
  const { logout } = useAuth();
  return (
    <Flex
      order={{ base: 1, md: 0 }}
      position="relative"
      flexShrink="0"
      direction={{ base: "row", md: "column" }}
      align="center"
      w={{ base: "100%", md: "6.5rem" }}
      px={{ base: "2", md: "0" }}
      py={{ base: "1.5", md: "5" }}
      gap="1.5"
      bg={{ base: "background", md: "transparent" }}
    >
      <Flex display={{ base: "none", md: "flex" }} direction="column" align="center" gap="1.5" mb="5">
        <Mark width="2.5rem" />
        <Text fontSize="sm" fontWeight="600">AtlasAssist</Text>
      </Flex>
      <Flex as="nav" aria-label="Navigation principale" direction={{ base: "row", md: "column" }} gap="1.5" flex={{ base: "4", md: "none" }} minW="0">
        {items.map(({ workspace, label, Icon }) => (
          <RailButton key={workspace} label={label} isActive={workspace === activeWorkspace} onClick={() => onSelect(workspace)}><Icon size={20} /></RailButton>
        ))}
      </Flex>
      <Flex display={{ base: "none", md: "flex" }} direction="column" gap="1.5" mt="auto">
        <ColorModeButton />
        <RailButton label="Quitter" onClick={logout}><LogOut size={20} /></RailButton>
      </Flex>
    </Flex>
  );
}

export function MobileHeader() {
  const { logout } = useAuth();
  return (
    <Flex display={{ base: "flex", md: "none" }} position="relative" flexShrink="0" align="center" gap="1" px="5" py="1.5">
      <Box flex="1"><Brand /></Box>
      <Flex><ColorModeButton /></Flex>
      <Flex><RailButton label="Quitter" onClick={logout}><LogOut size={20} /></RailButton></Flex>
    </Flex>
  );
}
