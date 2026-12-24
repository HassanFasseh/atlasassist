import {
  Box,
  Button,
  Card,
  Dialog,
  Flex,
  Heading,
  IconButton,
  Input,
  Menu,
  Spinner,
  Text,
  Textarea,
  VStack,
} from "@chakra-ui/react";
import { Check, Copy, Edit3, Menu as MenuIcon, MoreHorizontal, Plus, Send, TicketPlus, Trash2, X } from "lucide-react";
import { useEffect, useEffectEvent, useState, type FormEvent } from "react";

import {
  applicationInformationPrompts,
  getApplicationInformation,
  type ApplicationInformation,
} from "./application-information";
import { createChatSession, deleteChatSession, listChatMessages, listChatSessions, renameChatSession, submitQuestion } from "./api/chat";
import { ApiError, isUnauthorized } from "./api/client";
import { createTicketDraft } from "./api/tickets";
import type { ChatMessageResponse, ChatSessionResponse, QuerySourceResponse, TicketResponse } from "./api/types";
import { TicketReviewDialog } from "./TicketReviewDialog";
import { useAuth } from "./use-auth";
import { WorkspaceNavigation, type Workspace } from "./WorkspaceNavigation";

interface ChatWorkspaceProps {
  onNavigate: (workspace: Workspace) => void;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function sessionTitle(session: ChatSessionResponse): string {
  return session.title === "Untitled chat" ? "Nouvelle conversation" : session.title;
}

function sourceTitle(source: QuerySourceResponse): string {
  const name = source.document_name ?? `Document ${source.document_id}`;
  if (source.page_start === null || source.page_end === null) return name;
  return source.page_start === source.page_end
    ? `${name} · page ${source.page_start}`
    : `${name} · pages ${source.page_start} à ${source.page_end}`;
}

function citedIds(answer: string): Set<number> {
  const groups = answer.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g);
  return new Set(Array.from(groups).flatMap((group) => group[1].split(",").map(Number)));
}

function SourceList({ answer, sources }: { answer: string; sources: QuerySourceResponse[] }) {
  const cited = citedIds(answer);
  const citedSources = sources.filter((source) => cited.has(source.citation_id));
  const hasUnknownCitation = cited.size > citedSources.length;
  if (citedSources.length === 0) {
    return <Text mt="3" color="muted" fontSize="sm">Cette réponse ne cite aucun document. Ne l’appliquez pas sans vérifier.</Text>;
  }

  return (
    <Box as="section" aria-label="Sources de la réponse" mt="4" pt="4" borderTopWidth="1px" borderColor="border">
      <Text as="h3" mb="2" color="muted" fontSize="sm" fontWeight="700">Sources citées</Text>
      {hasUnknownCitation && <Text mb="2" color="warning" fontSize="sm" role="alert">Une citation de cette réponse ne correspond à aucun document. Vérifiez avant d’agir.</Text>}
      <VStack align="stretch" gap="2">
        {citedSources.map((source) => (
          <Box key={source.citation_id} px="3" py="2" bg="background" borderLeftWidth="2px" borderColor="primary" overflowWrap="anywhere">
            <Text fontSize="sm" fontWeight="600">[{source.citation_id}] {sourceTitle(source)}</Text>
            {source.excerpt && <Text mt="1" color="muted" fontSize="xs" dir="auto">{source.excerpt}</Text>}
          </Box>
        ))}
      </VStack>
    </Box>
  );
}

function ApplicationInformationPanel({ onChoosePrompt }: { onChoosePrompt: (prompt: string) => void }) {
  return (
    <Box px="4" py="4" borderWidth="1px" borderColor="border" bg="surface">
      <Text color="secondary" fontSize="xs" fontWeight="700" textTransform="uppercase" letterSpacing="0.08em">À propos d’AtlasAssist</Text>
      <Text mt="2" fontWeight="600">Des réponses tirées de vos documents, avec leurs sources</Text>
      <Text mt="1" color="muted" fontSize="sm">Posez votre question en français, en anglais, en arabe ou en darija.</Text>
      <Flex mt="3" wrap="wrap" gap="2">
        {applicationInformationPrompts.map((prompt) => <Button key={prompt} size="sm" variant="outline" onClick={() => onChoosePrompt(prompt)}>{prompt}</Button>)}
      </Flex>
    </Box>
  );
}

function ApplicationInformationExchange({ information }: { information: ApplicationInformation }) {
  return (
    <VStack align="stretch" gap="3">
      <Flex justify="end"><Card.Root maxW={{ base: "100%", md: "82%" }} bg="teal.700" color="white" borderColor="teal.700"><Card.Body px="4" py="3"><Text whiteSpace="pre-wrap" overflowWrap="anywhere">{information.question}</Text></Card.Body></Card.Root></Flex>
      <Box maxW={{ base: "100%", md: "82%" }} px="4" py="3" borderLeftWidth="3px" borderColor="secondary" bg="surface" overflowWrap="anywhere">
        <Text color="secondary" fontSize="xs" fontWeight="700" textTransform="uppercase" letterSpacing="0.08em">À propos de l’application</Text>
        <Text mt="2" whiteSpace="pre-wrap">{information.answer}</Text>
      </Box>
    </VStack>
  );
}

function CopyAnswerButton({ content }: { content: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");

  async function copyAnswer() {
    try {
      await navigator.clipboard.writeText(content);
      setStatus("copied");
    } catch {
      setStatus("error");
    }
  }

  return (
    <Flex mt="3" align="center" gap="2">
      <Button size="sm" variant="ghost" onClick={() => void copyAnswer()} aria-label="Copier la réponse">
        {status === "copied" ? <Check size={16} /> : <Copy size={16} />} {status === "copied" ? "Copié" : "Copier"}
      </Button>
      {status === "error" && <Text color="error" fontSize="xs" role="alert">Copie impossible.</Text>}
    </Flex>
  );
}

function ChatActions({ session, onRename, onDelete }: { session: ChatSessionResponse; onRename: () => void; onDelete: () => void }) {
  return (
    <Menu.Root positioning={{ placement: "bottom-end" }}>
      <Menu.Trigger asChild>
        <IconButton aria-label={`Actions pour ${session.title}`} title="Actions de la conversation" size="sm" variant="ghost"><MoreHorizontal size={18} /></IconButton>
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

function RenameChatDialog({ session, title, error, isSaving, onChange, onClose, onSave }: { session: ChatSessionResponse | null; title: string; error: string | null; isSaving: boolean; onChange: (value: string) => void; onClose: () => void; onSave: () => void }) {
  const isInvalid = !title.trim() || title.length > 120;
  return (
    <Dialog.Root open={session !== null} onOpenChange={(details) => !details.open && !isSaving && onClose()} placement="center">
      <Dialog.Backdrop />
      <Dialog.Positioner px={{ base: "1rem", md: "2rem" }}>
        <Dialog.Content maxW="28rem" bg="surface" borderColor="border">
          <Dialog.Header><Dialog.Title fontFamily="heading" fontWeight="500">Renommer la conversation</Dialog.Title></Dialog.Header>
          <Dialog.Body><Text asChild display="block" mb="1.5" fontSize="sm" fontWeight="600"><label htmlFor="chat-title">Nom</label></Text><Input id="chat-title" value={title} maxLength={120} disabled={isSaving} onChange={(event) => onChange(event.target.value)} aria-invalid={Boolean(error) || isInvalid} aria-describedby={error ? "rename-error" : undefined} autoFocus />{error && <Text id="rename-error" mt="3" color="error" fontSize="sm" role="alert">{error}</Text>}</Dialog.Body>
          <Dialog.Footer><Button variant="outline" disabled={isSaving} onClick={onClose}>Annuler</Button><Button colorPalette="teal" loading={isSaving} disabled={isSaving || isInvalid} onClick={onSave}>Enregistrer</Button></Dialog.Footer>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}

function DeleteChatDialog({ session, isDeleting, error, onClose, onConfirm }: { session: ChatSessionResponse | null; isDeleting: boolean; error: string | null; onClose: () => void; onConfirm: () => void }) {
  return (
    <Dialog.Root open={session !== null} onOpenChange={(details) => !details.open && !isDeleting && onClose()} placement="center">
      <Dialog.Backdrop />
      <Dialog.Positioner px={{ base: "1rem", md: "2rem" }}>
        <Dialog.Content maxW="28rem" bg="surface" borderColor="border">
          <Dialog.Header><Dialog.Title fontFamily="heading" fontWeight="500">Supprimer la conversation ?</Dialog.Title></Dialog.Header>
          <Dialog.Body><Text overflowWrap="anywhere">Supprimer « {session?.title} » et ses messages ?</Text><Text mt="3" color="muted" fontSize="sm">Cette action est irréversible. Les tickets déjà préparés sont conservés.</Text>{error && <Text mt="3" color="error" fontSize="sm" role="alert">{error}</Text>}</Dialog.Body>
          <Dialog.Footer><Button variant="outline" disabled={isDeleting} onClick={onClose}>Annuler</Button><Button colorPalette="red" loading={isDeleting} disabled={isDeleting} onClick={onConfirm}><Trash2 size={17} /> Supprimer</Button></Dialog.Footer>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}

function ChatSessionList({ sessions, selectedSessionId, isLoading, onSelect, onRename, onDelete }: { sessions: ChatSessionResponse[]; selectedSessionId: number | null; isLoading: boolean; onSelect: (sessionId: number) => void; onRename: (session: ChatSessionResponse) => void; onDelete: (session: ChatSessionResponse) => void }) {
  if (isLoading) return <Flex gap="2" align="center" color="muted" fontSize="sm" role="status"><Spinner size="sm" /> Chargement</Flex>;
  if (sessions.length === 0) return <Text color="muted" fontSize="sm">Créez une conversation pour poser une question.</Text>;
  return <Box flex="1" minH="0" overflowY="auto"><VStack align="stretch" gap="1">
    {sessions.map((session) => <Flex key={session.id} align="center" borderRadius="l2" bg={session.id === selectedSessionId ? "teal.subtle" : undefined}><Button flex="1" minW="0" variant="ghost" colorPalette={session.id === selectedSessionId ? "teal" : "gray"} justifyContent="start" h="auto" minH="3.5rem" px="3" py="2" onClick={() => onSelect(session.id)}><Box minW="0" textAlign="start"><Text fontSize="sm" fontWeight="600" truncate dir="auto">{sessionTitle(session)}</Text><Text mt="0.5" color="muted" fontSize="xs">{new Date(session.created_at).toLocaleDateString("fr-FR")}</Text></Box></Button><ChatActions session={session} onRename={() => onRename(session)} onDelete={() => onDelete(session)} /></Flex>)}
  </VStack></Box>;
}

function MobileChatSidebar({ open, onClose, onNavigate, sessions, selectedSessionId, isLoadingSessions, onCreateSession, onSelectSession, onRename, onDelete }: { open: boolean; onClose: () => void; onNavigate: (workspace: Workspace) => void; sessions: ChatSessionResponse[]; selectedSessionId: number | null; isLoadingSessions: boolean; onCreateSession: () => void; onSelectSession: (sessionId: number) => void; onRename: (session: ChatSessionResponse) => void; onDelete: (session: ChatSessionResponse) => void }) {
  return <Dialog.Root open={open} onOpenChange={(details) => !details.open && onClose()}><Dialog.Backdrop /><Dialog.Positioner justifyContent="flex-start"><Dialog.Content h="100dvh" maxW="19rem" borderRadius="0" bg="surface" borderColor="border"><Dialog.Header><Flex align="center" justify="space-between"><Dialog.Title fontFamily="heading" fontWeight="500">AtlasAssist</Dialog.Title><Dialog.CloseTrigger asChild><IconButton aria-label="Fermer le menu" title="Fermer le menu" variant="ghost"><X size={18} /></IconButton></Dialog.CloseTrigger></Flex></Dialog.Header><Dialog.Body display="flex" flexDirection="column" minH="0" px="0"><Box px="1.5rem" pb="4"><WorkspaceNavigation activeWorkspace="chat" onSelect={(workspace) => { onClose(); onNavigate(workspace); }} /></Box><Flex flex="1" minH="0" direction="column" borderTopWidth="1px" borderColor="border" px="1.5rem" pt="4"><Flex justify="space-between" align="center" mb="3"><Box><Text fontWeight="700">Conversations</Text></Box><IconButton aria-label="Nouvelle conversation" title="Nouvelle conversation" size="sm" variant="ghost" onClick={onCreateSession}><Plus size={18} /></IconButton></Flex><ChatSessionList sessions={sessions} selectedSessionId={selectedSessionId} isLoading={isLoadingSessions} onSelect={(sessionId) => { onSelectSession(sessionId); onClose(); }} onRename={onRename} onDelete={onDelete} /></Flex></Dialog.Body></Dialog.Content></Dialog.Positioner></Dialog.Root>;
}

function Message({ message }: { message: ChatMessageResponse }) {
  const isUser = message.role === "user";
  return (
    <Flex justify={isUser ? "end" : "start"}>
      <Card.Root maxW={{ base: "100%", md: "82%" }} bg={isUser ? "teal.700" : "surface"} color={isUser ? "white" : "text"} borderColor={isUser ? "teal.700" : "border"}>
        <Card.Body gap="0" px="4" py="3">
          <Text dir="auto" whiteSpace="pre-wrap" overflowWrap="anywhere">{message.content}</Text>
          {!isUser && <SourceList answer={message.content} sources={message.sources} />}
          {!isUser && <CopyAnswerButton content={message.content} />}
        </Card.Body>
      </Card.Root>
    </Flex>
  );
}

export function ChatWorkspace({ onNavigate }: ChatWorkspaceProps) {
  const { logout, token } = useAuth();
  const [sessions, setSessions] = useState<ChatSessionResponse[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessageResponse[]>([]);
  const [applicationInformation, setApplicationInformation] = useState<ApplicationInformation | null>(null);
  const [question, setQuestion] = useState("");
  const [isLoadingSessions, setIsLoadingSessions] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [sessionPendingDeletion, setSessionPendingDeletion] = useState<ChatSessionResponse | null>(null);
  const [isDeletingSession, setIsDeletingSession] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [sessionPendingRename, setSessionPendingRename] = useState<ChatSessionResponse | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [isRenamingSession, setIsRenamingSession] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [reviewedTicket, setReviewedTicket] = useState<TicketResponse | null>(null);
  const [isDraftingTicket, setIsDraftingTicket] = useState(false);
  const selectedSession = sessions.find((session) => session.id === selectedSessionId);
  const selectedTitle = selectedSession ? sessionTitle(selectedSession) : "Conversations";
  const canDraftTicket = messages.some((message) => message.role === "user");
  const handleUnauthorized = useEffectEvent(logout);

  async function selectSession(sessionId: number) {
    if (!token) return;
    setSelectedSessionId(sessionId);
    setIsLoadingMessages(true);
    setError(null);
    setApplicationInformation(null);
    try {
      const loadedMessages = await listChatMessages(token, sessionId);
      setMessages(loadedMessages);
    } catch (requestError) {
      if (isUnauthorized(requestError)) logout();
      else setError(errorMessage(requestError, "Impossible de charger cette conversation."));
    } finally {
      setIsLoadingMessages(false);
    }
  }

  useEffect(() => {
    if (!token) return;
    void listChatSessions(token)
      .then((loadedSessions) => {
        setSessions(loadedSessions);
        const initialSession = loadedSessions[0];
        if (!initialSession) {
          setIsLoadingMessages(false);
          return;
        }
        setSelectedSessionId(initialSession.id);
        setApplicationInformation(null);
        void listChatMessages(token, initialSession.id)
          .then((loadedMessages) => {
            setMessages(loadedMessages);
          })
          .catch((requestError: unknown) => {
            if (isUnauthorized(requestError)) handleUnauthorized();
            else setError(errorMessage(requestError, "Impossible de charger cette conversation."));
          })
          .finally(() => setIsLoadingMessages(false));
      })
      .catch((requestError: unknown) => {
        if (isUnauthorized(requestError)) handleUnauthorized();
        else setError(errorMessage(requestError, "Impossible de charger les conversations. Vérifiez que le serveur est démarré."));
      })
      .finally(() => setIsLoadingSessions(false));
  }, [token]);

  async function createSession() {
    if (!token) return;
    setError(null);
    try {
      const session = await createChatSession(token);
      setSessions((currentSessions) => [session, ...currentSessions.filter((currentSession) => currentSession.id !== session.id)]);
      await selectSession(session.id);
    } catch (requestError) {
      if (isUnauthorized(requestError)) logout();
      else setError(errorMessage(requestError, "Impossible de créer une conversation."));
    }
  }

  async function confirmDeleteSession() {
    if (!token || !sessionPendingDeletion) return;
    const session = sessionPendingDeletion;
    setIsDeletingSession(true);
    setDeleteError(null);
    try {
      await deleteChatSession(token, session.id);
      setSessions((currentSessions) => currentSessions.filter((currentSession) => currentSession.id !== session.id));
      if (selectedSessionId === session.id) {
        setSelectedSessionId(null);
        setMessages([]);
        setApplicationInformation(null);
        setQuestion("");
      }
      setSessionPendingDeletion(null);
      setSuccess("Conversation supprimée.");
    } catch (requestError) {
      if (isUnauthorized(requestError)) logout();
      else setDeleteError(errorMessage(requestError, "Impossible de supprimer cette conversation."));
    } finally {
      setIsDeletingSession(false);
    }
  }

  async function confirmRenameSession() {
    if (!token || !sessionPendingRename || !renameTitle.trim()) return;
    const session = sessionPendingRename;
    setIsRenamingSession(true);
    setRenameError(null);
    try {
      const renamedSession = await renameChatSession(token, session.id, renameTitle.trim());
      setSessions((currentSessions) => currentSessions.map((currentSession) => currentSession.id === renamedSession.id ? renamedSession : currentSession));
      setSessionPendingRename(null);
      setSuccess("Conversation renommée.");
    } catch (requestError) {
      if (isUnauthorized(requestError)) logout();
      else setRenameError(errorMessage(requestError, "Impossible de renommer cette conversation."));
    } finally {
      setIsRenamingSession(false);
    }
  }

  async function draftTicket() {
    if (!token || selectedSessionId === null) return;
    setIsDraftingTicket(true);
    setError(null);
    setSuccess(null);
    try {
      setReviewedTicket(await createTicketDraft(token, selectedSessionId));
    } catch (requestError) {
      if (isUnauthorized(requestError)) logout();
      else setError(errorMessage(requestError, "Impossible de préparer le ticket."));
    } finally {
      setIsDraftingTicket(false);
    }
  }

  async function sendQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || selectedSessionId === null || !question.trim()) return;
    const submittedQuestion = question.trim();
    setQuestion("");
    setIsSubmitting(true);
    setError(null);
    const localInformation = getApplicationInformation(submittedQuestion);
    if (localInformation) {
      setApplicationInformation(localInformation);
      setIsSubmitting(false);
      return;
    }
    setApplicationInformation(null);
    try {
      await submitQuestion(token, selectedSessionId, submittedQuestion);
      const [updatedMessages, updatedSessions] = await Promise.all([
        listChatMessages(token, selectedSessionId),
        listChatSessions(token),
      ]);
      setMessages(updatedMessages);
      setSessions(updatedSessions);
    } catch (requestError) {
      if (isUnauthorized(requestError)) logout();
      else {
        setError(errorMessage(requestError, "Impossible de répondre à cette question."));
        void listChatMessages(token, selectedSessionId).then(setMessages).catch(() => undefined);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Flex flex="1" minH="0" direction={{ base: "column", lg: "row" }}>
      <Box display={{ base: "none", lg: "flex" }}><WorkspaceNavigation activeWorkspace="chat" onSelect={onNavigate} /></Box>

      <Flex flex="1" minW="0" minH="0" direction={{ base: "column", lg: "row" }}>
        <Box display={{ base: "none", lg: "flex" }} w="16rem" flexShrink="0" px="1.5rem" py="1.5rem" borderRightWidth="1px" borderColor="border" bg="surface" flexDirection="column">
          <Flex justify="space-between" align="center" mb="3"><Box><Text fontWeight="700">Conversations</Text></Box><IconButton aria-label="Nouvelle conversation" title="Nouvelle conversation" size="sm" variant="ghost" onClick={createSession}><Plus size={18} /></IconButton></Flex>
          <ChatSessionList sessions={sessions} selectedSessionId={selectedSessionId} isLoading={isLoadingSessions} onSelect={(sessionId) => void selectSession(sessionId)} onRename={(session) => { setRenameError(null); setRenameTitle(session.title); setSessionPendingRename(session); }} onDelete={(session) => { setDeleteError(null); setSessionPendingDeletion(session); }} />
        </Box>

        <Flex as="main" flex="1" minW="0" minH="0" direction="column" px={{ base: "1.25rem", md: "3rem" }} py={{ base: "1.5rem", md: "2rem" }}>
          <Flex display={{ base: "flex", lg: "none" }} flexShrink="0" align="center" gap="3" mb="3" pb="3" borderBottomWidth="1px" borderColor="border"><IconButton aria-label="Ouvrir le menu" title="Ouvrir le menu" variant="ghost" onClick={() => setIsSidebarOpen(true)}><MenuIcon size={19} /></IconButton><Text minW="0" fontWeight="600" truncate>{selectedTitle}</Text></Flex>
          <Box display={{ base: "none", lg: "block" }} flexShrink="0" mb="4"><Text color="secondary" fontSize="sm" fontWeight="700" textTransform="uppercase" letterSpacing="0.08em">Conversation</Text><Heading dir="auto" mt="2" fontFamily="heading" fontSize="3xl" fontWeight="500">{selectedTitle}</Heading></Box>
          {error && <Box id="chat-error" mb="4" px="3" py="2" borderLeftWidth="3px" borderColor="error" bg="surface" role="alert"><Text color="error" fontSize="sm">{error}</Text></Box>}
          {success && <Box mb="4" px="3" py="2" borderLeftWidth="3px" borderColor="success" bg="surface" aria-live="polite"><Text color="success" fontSize="sm">{success}</Text></Box>}
          {selectedSessionId === null ? <Flex flex="1" align="center" justify="center" minH="16rem" direction="column" gap="3" textAlign="center"><Text fontWeight="600">Comment pouvons-nous vous aider ?</Text><Text color="muted" fontSize="sm">Créez une conversation, puis décrivez votre problème.</Text><Button colorPalette="teal" onClick={createSession}><Plus size={18} /> Nouvelle conversation</Button></Flex> : <>
            <VStack flex="1" minH="0" overflowY="auto" align="stretch" justify={messages.length === 0 && !isLoadingMessages ? "center" : "start"} gap="4" pr="1">
              {isLoadingMessages ? <Flex align="center" justify="center" minH="12rem" gap="3" color="muted" role="status"><Spinner size="sm" /> Chargement de la conversation</Flex> : messages.length === 0 ? <ApplicationInformationPanel onChoosePrompt={setQuestion} /> : messages.map((message) => <Message key={message.id} message={message} />)}
              {applicationInformation && <ApplicationInformationExchange information={applicationInformation} />}
              {isSubmitting && <Flex align="center" gap="3" color="muted" role="status"><Spinner size="sm" /> Recherche dans les documents</Flex>}
            </VStack>
            <Box asChild mt="6"><form onSubmit={sendQuestion}><Flex direction={{ base: "column", sm: "row" }} gap="3"><Textarea aria-label="Votre question" dir="auto" aria-describedby={error ? "chat-error" : undefined} aria-invalid={Boolean(error)} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Décrivez votre problème ou posez une question" disabled={isSubmitting} resize="vertical" minH="5rem" /><Button type="submit" alignSelf={{ base: "stretch", sm: "end" }} colorPalette="teal" loading={isSubmitting} disabled={isSubmitting || !question.trim()}><Send size={18} /> Envoyer</Button></Flex></form></Box>
            {canDraftTicket && <Flex mt="3" align="center" gap="3" wrap="wrap"><Button size="sm" variant="outline" loading={isDraftingTicket} loadingText="Préparation du ticket" disabled={isDraftingTicket || isSubmitting} onClick={() => void draftTicket()}><TicketPlus size={16} /> Préparer un ticket</Button><Text color="muted" fontSize="xs">Vous relisez le brouillon avant tout envoi au support.</Text></Flex>}
          </>}
        </Flex>
      </Flex>
      {reviewedTicket && <TicketReviewDialog key={reviewedTicket.id} ticket={reviewedTicket} onClose={(outcome) => { setReviewedTicket(null); if (outcome) setSuccess(outcome); }} />}
      <DeleteChatDialog session={sessionPendingDeletion} isDeleting={isDeletingSession} error={deleteError} onClose={() => setSessionPendingDeletion(null)} onConfirm={() => void confirmDeleteSession()} />
      <RenameChatDialog session={sessionPendingRename} title={renameTitle} error={renameError} isSaving={isRenamingSession} onChange={setRenameTitle} onClose={() => setSessionPendingRename(null)} onSave={() => void confirmRenameSession()} />
      <MobileChatSidebar open={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} onNavigate={onNavigate} sessions={sessions} selectedSessionId={selectedSessionId} isLoadingSessions={isLoadingSessions} onCreateSession={() => { void createSession(); setIsSidebarOpen(false); }} onSelectSession={(sessionId) => void selectSession(sessionId)} onRename={(session) => { setRenameError(null); setRenameTitle(session.title); setSessionPendingRename(session); }} onDelete={(session) => { setDeleteError(null); setSessionPendingDeletion(session); }} />
    </Flex>
  );
}