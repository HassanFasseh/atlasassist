import { Box, Button, Dialog, Flex, IconButton, Input, Menu, Spinner, Text } from "@chakra-ui/react";
import { Edit3, MoreHorizontal, Trash2 } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";

import { deleteChatSession, listChatSessions, renameChatSession } from "./api/chat";
import { ApiError, isUnauthorized } from "./api/client";
import type { ChatSessionResponse } from "./api/types";
import { PageLayout } from "./PageLayout";
import { Sheet } from "./Sheet";
import { useAuth } from "./use-auth";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function sessionTitle(session: ChatSessionResponse): string {
  return session.title === "Untitled chat" ? "Conversation sans question" : session.title;
}

function ChatActions({ session, onRename, onDelete }: { session: ChatSessionResponse; onRename: () => void; onDelete: () => void }) {
  return (
    <Menu.Root positioning={{ placement: "bottom-end" }}>
      <Menu.Trigger asChild>
        <IconButton aria-label={`Actions pour ${sessionTitle(session)}`} title="Actions de la conversation" size="sm" variant="ghost"><MoreHorizontal size={18} /></IconButton>
      </Menu.Trigger>
      <Menu.Positioner>
        <Menu.Content>
          <Menu.Item value="rename" onClick={onRename}><Edit3 size={16} /> Renommer</Menu.Item>
          <Menu.Item value="delete" color="error" onClick={onDelete}><Trash2 size={16} /> Supprimer</Menu.Item>
        </Menu.Content>
      </Menu.Positioner>
    </Menu.Root>
  );
}

function RenameChatDialog({ title, error, isSaving, onChange, onClose, onSave }: { title: string; error: string | null; isSaving: boolean; onChange: (value: string) => void; onClose: () => void; onSave: () => void }) {
  const isInvalid = !title.trim() || title.length > 120;
  return (
    <Dialog.Root open onOpenChange={(details) => !details.open && !isSaving && onClose()} placement="center">
      <Dialog.Backdrop />
      <Dialog.Positioner px={{ base: "1rem", md: "2rem" }}>
        <Dialog.Content maxW="28rem" bg="surface">
          <Dialog.Header><Dialog.Title>Renommer la conversation</Dialog.Title></Dialog.Header>
          <Dialog.Body>
            <Text asChild display="block" mb="1.5" fontSize="sm" fontWeight="600"><label htmlFor="chat-title">Nom</label></Text>
            <Input id="chat-title" dir="auto" value={title} maxLength={120} disabled={isSaving} onChange={(event) => onChange(event.target.value)} aria-invalid={Boolean(error) || isInvalid} aria-describedby={error ? "rename-error" : undefined} autoFocus />
            {error && <Text id="rename-error" mt="3" color="error" fontSize="sm" role="alert">{error}</Text>}
          </Dialog.Body>
          <Dialog.Footer>
            <Button variant="outline" disabled={isSaving} onClick={onClose}>Annuler</Button>
            <Button colorPalette="clay" loading={isSaving} disabled={isSaving || isInvalid} onClick={onSave}>Enregistrer</Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}

function DeleteChatDialog({ session, isDeleting, error, onClose, onConfirm }: { session: ChatSessionResponse; isDeleting: boolean; error: string | null; onClose: () => void; onConfirm: () => void }) {
  return (
    <Dialog.Root open onOpenChange={(details) => !details.open && !isDeleting && onClose()} placement="center">
      <Dialog.Backdrop />
      <Dialog.Positioner px={{ base: "1rem", md: "2rem" }}>
        <Dialog.Content maxW="28rem" bg="surface">
          <Dialog.Header><Dialog.Title>Supprimer la conversation ?</Dialog.Title></Dialog.Header>
          <Dialog.Body>
            <Text overflowWrap="anywhere">Supprimer « {sessionTitle(session)} » et ses messages ?</Text>
            <Text mt="3" color="muted" fontSize="sm">Cette action est irréversible. Les tickets déjà préparés sont conservés.</Text>
            {error && <Text mt="3" color="error" fontSize="sm" role="alert">{error}</Text>}
          </Dialog.Body>
          <Dialog.Footer>
            <Button variant="outline" disabled={isDeleting} onClick={onClose}>Annuler</Button>
            <Button colorPalette="red" loading={isDeleting} disabled={isDeleting} onClick={onConfirm}><Trash2 size={17} /> Supprimer</Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}

export function HistoryWorkspace({ onOpenSession }: { onOpenSession: (sessionId: number) => void }) {
  const { logout, token } = useAuth();
  const [sessions, setSessions] = useState<ChatSessionResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pendingDeletion, setPendingDeletion] = useState<ChatSessionResponse | null>(null);
  const [pendingRename, setPendingRename] = useState<ChatSessionResponse | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const handleUnauthorized = useEffectEvent(logout);

  useEffect(() => {
    if (!token) return;
    void listChatSessions(token)
      .then(setSessions)
      .catch((requestError: unknown) => {
        if (isUnauthorized(requestError)) handleUnauthorized();
        else setError(errorMessage(requestError, "Impossible de charger les conversations. Vérifiez que le serveur est démarré."));
      })
      .finally(() => setIsLoading(false));
  }, [token]);

  async function save(action: () => Promise<void>, fallback: string) {
    setIsSaving(true);
    setDialogError(null);
    try {
      await action();
    } catch (requestError) {
      if (isUnauthorized(requestError)) logout();
      else setDialogError(errorMessage(requestError, fallback));
    } finally {
      setIsSaving(false);
    }
  }

  function confirmDelete() {
    if (!token || !pendingDeletion) return;
    const { id } = pendingDeletion;
    void save(async () => {
      await deleteChatSession(token, id);
      setSessions((current) => current.filter((session) => session.id !== id));
      setPendingDeletion(null);
      setSuccess("Conversation supprimée.");
    }, "Impossible de supprimer cette conversation.");
  }

  function confirmRename() {
    if (!token || !pendingRename || !renameTitle.trim()) return;
    const { id } = pendingRename;
    void save(async () => {
      const renamed = await renameChatSession(token, id, renameTitle.trim());
      setSessions((current) => current.map((session) => (session.id === id ? renamed : session)));
      setPendingRename(null);
      setSuccess("Conversation renommée.");
    }, "Impossible de renommer cette conversation.");
  }

  return (
    <PageLayout title="Historique" description="Reprenez une conversation là où vous l’avez laissée." error={error} success={success}>
      {isLoading ? (
        <Flex minH="8rem" align="center" gap="3" color="muted" role="status"><Spinner size="sm" /> Chargement</Flex>
      ) : sessions.length === 0 ? (
        !error && <Sheet><Text fontWeight="600">Aucune conversation</Text><Text mt="1" color="muted" fontSize="sm">Vos questions apparaîtront ici.</Text></Sheet>
      ) : (
        <Sheet py="2">
          {sessions.map((session) => (
            <Flex key={session.id} align="center" gap="2" borderBottomWidth="1px" borderColor="border" _last={{ borderBottomWidth: "0" }}>
              <Button variant="plain" flex="1" minW="0" h="auto" px="0" py="4" justifyContent="start" color="text" _hover={{ color: "primary" }} onClick={() => onOpenSession(session.id)}>
                <Box minW="0" textAlign="start">
                  <Text dir="auto" fontWeight="600" truncate>{sessionTitle(session)}</Text>
                  <Text mt="1" color="muted" fontSize="sm" fontWeight="400">{new Date(session.created_at).toLocaleDateString("fr-FR")}</Text>
                </Box>
              </Button>
              <ChatActions session={session} onRename={() => { setDialogError(null); setRenameTitle(sessionTitle(session)); setPendingRename(session); }} onDelete={() => { setDialogError(null); setPendingDeletion(session); }} />
            </Flex>
          ))}
        </Sheet>
      )}
      {pendingDeletion && <DeleteChatDialog session={pendingDeletion} isDeleting={isSaving} error={dialogError} onClose={() => setPendingDeletion(null)} onConfirm={confirmDelete} />}
      {pendingRename && <RenameChatDialog title={renameTitle} error={dialogError} isSaving={isSaving} onChange={setRenameTitle} onClose={() => setPendingRename(null)} onSave={confirmRename} />}
    </PageLayout>
  );
}
