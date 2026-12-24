import { Badge, Box, Button, Flex, Heading, Spinner, Text, VStack } from "@chakra-ui/react";
import { useEffect, useEffectEvent, useState } from "react";

import { ApiError, isUnauthorized } from "./api/client";
import { listTickets } from "./api/tickets";
import type { TicketResponse } from "./api/types";
import { categoryLabels, priorityLabels } from "./ticket-labels";
import { TicketReviewDialog } from "./TicketReviewDialog";
import { useAuth } from "./use-auth";
import { WorkspaceNavigation, type Workspace } from "./WorkspaceNavigation";

export function TicketWorkspace({ onNavigate }: { onNavigate: (workspace: Workspace) => void }) {
  const { logout, token, user } = useAuth();
  const [tickets, setTickets] = useState<TicketResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [reviewedTicket, setReviewedTicket] = useState<TicketResponse | null>(null);
  const [version, setVersion] = useState(0);
  const handleUnauthorized = useEffectEvent(logout);
  const isTechnician = user?.role === "technician";

  useEffect(() => {
    if (!token) return;
    void listTickets(token)
      .then((loadedTickets) => {
        setTickets(loadedTickets);
        setError(null);
      })
      .catch((requestError: unknown) => {
        if (isUnauthorized(requestError)) handleUnauthorized();
        else setError(requestError instanceof ApiError ? requestError.message : "Impossible de charger les tickets. Vérifiez que le serveur est démarré.");
      })
      .finally(() => setIsLoading(false));
  }, [token, version]);

  return (
    <Flex flex="1" minH="0" overflowY="auto" direction={{ base: "column", md: "row" }}>
      <WorkspaceNavigation activeWorkspace="tickets" onSelect={onNavigate} />
      <Box as="main" flex="1" minW="0" px={{ base: "1.25rem", md: "3rem" }} py={{ base: "2.5rem", md: "4rem" }}>
        <VStack align="stretch" gap="6" maxW="52rem">
          <Box>
            <Text color="secondary" fontSize="sm" fontWeight="700" textTransform="uppercase" letterSpacing="0.08em">Support</Text>
            <Heading mt="2" fontFamily="heading" fontSize={{ base: "3xl", md: "4xl" }} fontWeight="500">Tickets</Heading>
            <Text mt="2" color="muted">{isTechnician ? "Vos brouillons et tous les tickets créés par les employés." : "Vos brouillons et vos tickets. Pour en préparer un, partez d’une conversation."}</Text>
          </Box>
          {error && <Text color="error" fontSize="sm" role="alert">{error}</Text>}
          {success && <Text color="success" fontSize="sm" aria-live="polite">{success}</Text>}
          {isLoading ? (
            <Flex minH="8rem" align="center" gap="3" color="muted" role="status"><Spinner size="sm" /> Chargement des tickets</Flex>
          ) : tickets.length === 0 && !error ? (
            <Box px="4" py="6" borderWidth="1px" borderColor="border" bg="surface"><Text fontWeight="600">Aucun ticket</Text></Box>
          ) : (
            <VStack align="stretch" gap="0" borderTopWidth="1px" borderColor="border">
              {tickets.map((ticket) => (
                <Box key={ticket.id} py="4" borderBottomWidth="1px" borderColor="border">
                  <Flex justify="space-between" align="start" gap="4">
                    <Text dir="auto" fontWeight="600" overflowWrap="anywhere">{ticket.title}</Text>
                    <Badge flexShrink="0" colorPalette={ticket.status === "created" ? "green" : "orange"} variant="subtle">{ticket.status === "created" ? "Créé" : "Brouillon"}</Badge>
                  </Flex>
                  <Text mt="1" color="muted" fontSize="sm" overflowWrap="anywhere">
                    {categoryLabels[ticket.category]} · Priorité {priorityLabels[ticket.priority].toLowerCase()} · {new Date(ticket.confirmed_at ?? ticket.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}{!ticket.is_mine && ` · ${ticket.requester_email}`}
                  </Text>
                  <Text mt="2" dir="auto" fontSize="sm" whiteSpace="pre-wrap" overflowWrap="anywhere">{ticket.description}</Text>
                  {ticket.status === "draft" && <Button mt="3" size="sm" variant="outline" onClick={() => setReviewedTicket(ticket)}>Vérifier et créer</Button>}
                </Box>
              ))}
            </VStack>
          )}
        </VStack>
      </Box>
      {reviewedTicket && (
        <TicketReviewDialog
          key={reviewedTicket.id}
          ticket={reviewedTicket}
          onClose={(outcome) => {
            setReviewedTicket(null);
            if (outcome) {
              setSuccess(outcome);
              setVersion((currentVersion) => currentVersion + 1);
            }
          }}
        />
      )}
    </Flex>
  );
}
