import { Box, Button, Dialog, Flex, Input, NativeSelect, Text, Textarea, VStack } from "@chakra-ui/react";
import { Check, Trash2 } from "lucide-react";
import { useState } from "react";

import { ApiError, isUnauthorized } from "./api/client";
import { confirmTicket, discardTicketDraft, saveTicketDraft } from "./api/tickets";
import type { TicketContent, TicketResponse } from "./api/types";
import { categoryLabels, priorityLabels } from "./ticket-labels";
import { useAuth } from "./use-auth";

interface TicketReviewDialogProps {
  ticket: TicketResponse;
  /** Receives a message when the draft was saved, confirmed, or discarded. */
  onClose: (outcome: string | null) => void;
}

function SelectField<Value extends string>({ id, label, value, options, disabled, onChange }: { id: string; label: string; value: Value; options: Record<Value, string>; disabled: boolean; onChange: (value: Value) => void }) {
  return (
    <Box flex="1">
      <Text asChild display="block" mb="1.5" fontSize="sm" fontWeight="600"><label htmlFor={id}>{label}</label></Text>
      <NativeSelect.Root disabled={disabled}>
        <NativeSelect.Field id={id} value={value} onChange={(event) => onChange(event.target.value as Value)}>
          {(Object.keys(options) as Value[]).map((option) => <option key={option} value={option}>{options[option]}</option>)}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
    </Box>
  );
}

export function TicketReviewDialog({ ticket, onClose }: TicketReviewDialogProps) {
  const { logout, token } = useAuth();
  const [content, setContent] = useState<TicketContent>({
    title: ticket.title,
    description: ticket.description,
    category: ticket.category,
    priority: ticket.priority,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isInvalid = !content.title.trim() || !content.description.trim();

  async function run(action: (token: string) => Promise<unknown>, outcome: string) {
    if (!token) return;
    setIsSaving(true);
    setError(null);
    try {
      await action(token);
      onClose(outcome);
    } catch (requestError) {
      if (isUnauthorized(requestError)) logout();
      else setError(requestError instanceof ApiError ? requestError.message : "Le serveur est injoignable. Rien n’a été envoyé.");
      setIsSaving(false);
    }
  }

  return (
    <Dialog.Root open onOpenChange={(details) => !details.open && !isSaving && onClose(null)} placement="center" scrollBehavior="inside">
      <Dialog.Backdrop />
      <Dialog.Positioner px={{ base: "1rem", md: "2rem" }}>
        <Dialog.Content maxW="40rem" bg="surface" borderColor="border">
          <Dialog.Header><Dialog.Title fontFamily="heading" fontWeight="500">Vérifier le ticket</Dialog.Title></Dialog.Header>
          <Dialog.Body>
            <VStack align="stretch" gap="4">
              <Text color="muted" fontSize="sm">Ce brouillon est rédigé automatiquement et peut contenir des erreurs. Corrigez-le et retirez tout mot de passe. Le support ne le verra qu’après votre confirmation.</Text>
              <Box>
                <Text asChild display="block" mb="1.5" fontSize="sm" fontWeight="600"><label htmlFor="ticket-title">Titre</label></Text>
                <Input id="ticket-title" dir="auto" maxLength={120} value={content.title} disabled={isSaving} onChange={(event) => setContent({ ...content, title: event.target.value })} />
              </Box>
              <Box>
                <Text asChild display="block" mb="1.5" fontSize="sm" fontWeight="600"><label htmlFor="ticket-description">Description</label></Text>
                <Textarea id="ticket-description" dir="auto" rows={9} maxLength={5000} value={content.description} disabled={isSaving} onChange={(event) => setContent({ ...content, description: event.target.value })} />
              </Box>
              <Flex gap="4" direction={{ base: "column", sm: "row" }}>
                <SelectField id="ticket-category" label="Catégorie" value={content.category} options={categoryLabels} disabled={isSaving} onChange={(category) => setContent({ ...content, category })} />
                <SelectField id="ticket-priority" label="Priorité" value={content.priority} options={priorityLabels} disabled={isSaving} onChange={(priority) => setContent({ ...content, priority })} />
              </Flex>
              {error && <Text color="error" fontSize="sm" role="alert">{error}</Text>}
            </VStack>
          </Dialog.Body>
          <Dialog.Footer flexWrap="wrap">
            <Button variant="ghost" color="error" disabled={isSaving} onClick={() => void run((currentToken) => discardTicketDraft(currentToken, ticket.id), "Brouillon supprimé.")}><Trash2 size={16} /> Supprimer</Button>
            <Button variant="outline" disabled={isSaving || isInvalid} onClick={() => void run((currentToken) => saveTicketDraft(currentToken, ticket.id, content), "Brouillon enregistré. Il n’a pas été envoyé.")}>Garder en brouillon</Button>
            <Button colorPalette="teal" loading={isSaving} disabled={isSaving || isInvalid} onClick={() => void run((currentToken) => confirmTicket(currentToken, ticket.id, content), "Ticket créé et visible par le support.")}><Check size={16} /> Confirmer et créer</Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}
