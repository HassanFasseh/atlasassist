import { Box, Button, VStack } from "@chakra-ui/react";
import { Files, MessageSquare, Ticket } from "lucide-react";

export type Workspace = "documents" | "chat" | "tickets";

const items = [
  { workspace: "chat", label: "Conversations", Icon: MessageSquare },
  { workspace: "documents", label: "Documents", Icon: Files },
  { workspace: "tickets", label: "Tickets", Icon: Ticket },
] as const;

interface WorkspaceNavigationProps {
  activeWorkspace: Workspace;
  onSelect: (workspace: Workspace) => void;
}

export function WorkspaceNavigation({ activeWorkspace, onSelect }: WorkspaceNavigationProps) {
  return (
    <Box
      as="nav"
      aria-label="Navigation principale"
      w={{ base: "100%", md: "14rem" }}
      px={{ base: "1.25rem", md: "1.5rem" }}
      py={{ base: "1rem", md: "1.5rem" }}
      borderBottomWidth={{ base: "1px", md: "0" }}
      borderRightWidth={{ base: "0", md: "1px" }}
      borderColor="border"
      bg="surface"
    >
      <VStack align="stretch" gap="1">
        {items.map(({ workspace, label, Icon }) => (
          <Button
            key={workspace}
            variant={activeWorkspace === workspace ? "subtle" : "ghost"}
            colorPalette={activeWorkspace === workspace ? "teal" : "gray"}
            aria-current={activeWorkspace === workspace ? "page" : undefined}
            justifyContent="start"
            onClick={() => onSelect(workspace)}
          >
            <Icon size={17} /> {label}
          </Button>
        ))}
      </VStack>
    </Box>
  );
}
