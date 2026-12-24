import { Badge, Box, Button, Flex, Spinner, Text } from "@chakra-ui/react";
import { useEffect, useEffectEvent, useState } from "react";

import { ApiError, isUnauthorized } from "./api/client";
import { listTickets } from "./api/tickets";
import type { TicketResponse } from "./api/types";
import { PageLayout } from "./PageLayout";
import { Sheet } from "./Sheet";
import { categoryLabels, priorityLabels } from "./ticket-labels";
import { TicketReviewDialog } from "./TicketReviewDialog";
import { useAuth } from "./use-auth";

export function TicketWorkspace() {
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
    <PageLayout title="Tickets" description={isTechnician ? "Vos brouillons et tous les tickets créés par les employés." : "Vos brouillons et vos tickets. Pour en préparer un, posez d’abord une question."} error={error} success={success}>
          {isLoading ? (
            <Flex minH="8rem" align="center" gap="3" color="muted" role="status"><Spinner size="sm" /> Chargement des tickets</Flex>
          ) : tickets.length === 0 ? (
            !error && <Sheet><Text fontWeight="600">Aucun ticket</Text></Sheet>
          ) : (
            <Sheet py="2">
              {tickets.map((ticket) => (
                <Box key={ticket.id} py="5" borderBottomWidth="1px" borderColor="border" _last={{ borderBottomWidth: "0" }}>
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
            </Sheet>
          )}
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
    </PageLayout>
  );
}
