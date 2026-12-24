import { Box, Button, Flex, Heading, Spinner, Text, Textarea, VStack } from "@chakra-ui/react";
import { ArrowUp, Check, Copy, TicketPlus } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import {
  applicationInformationPrompts,
  getApplicationInformation,
  type ApplicationInformation,
} from "./application-information";
import { createChatSession, listChatMessages, submitQuestion } from "./api/chat";
import { ApiError, isUnauthorized } from "./api/client";
import { createTicketDraft } from "./api/tickets";
import type { ChatMessageResponse, QuerySourceResponse, TicketResponse } from "./api/types";
import { Sheet } from "./Sheet";
import { TicketReviewDialog } from "./TicketReviewDialog";
import { useAuth } from "./use-auth";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

// Same limit as the backend, which cuts longer passages.
const SOURCE_EXCERPT_MAX_LENGTH = 300;

const CITATION_GROUP = /(\[\d+(?:\s*,\s*\d+)*\])/;

function parseCitation(part: string): number[] {
  return CITATION_GROUP.test(part) ? part.slice(1, -1).split(",").map(Number) : [];
}

function pageLabel(source: QuerySourceResponse): string | null {
  if (source.page_start === null || source.page_end === null) return null;
  return source.page_start === source.page_end
    ? `page ${source.page_start}`
    : `pages ${source.page_start} à ${source.page_end}`;
}

function Question({ content, isLatest }: { content: string; isLatest: boolean }) {
  const isShort = content.length <= 110;
  return <Heading as="h2" dir="auto" whiteSpace="pre-wrap" overflowWrap="anywhere" {...(isLatest && isShort ? { textStyle: "display" } : { fontSize: "xl", fontWeight: "400", lineHeight: "1.4" })}>{content}</Heading>;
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
    <Flex align="center" gap="2">
      {status === "error" && <Text color="error" fontSize="xs" role="alert">Copie impossible.</Text>}
      <Button size="sm" variant="ghost" onClick={() => void copyAnswer()} aria-label="Copier la réponse">
        {status === "copied" ? <Check size={16} /> : <Copy size={16} />} {status === "copied" ? "Copié" : "Copier"}
      </Button>
    </Flex>
  );
}

function Answer({ message }: { message: ChatMessageResponse }) {
  const [openId, setOpenId] = useState<number | null>(null);
  const parts = message.content.split(CITATION_GROUP);
  const cited = new Set(parts.flatMap(parseCitation));
  const sources = message.sources.filter((source) => cited.has(source.citation_id));
  const known = new Set(sources.map((source) => source.citation_id));
  const openSource = sources.find((source) => source.citation_id === openId);
  const toggle = (id: number) => setOpenId((current) => (current === id ? null : id));

  return (
    <Sheet>
      <Text dir="auto" fontSize="md" lineHeight="1.75" whiteSpace="pre-wrap" overflowWrap="anywhere">
        {parts.map((part, index) => {
          const ids = parseCitation(part);
          if (ids.length === 0) return part;
          return ids.map((id) => known.has(id) ? (
            <Box asChild key={`${index}-${id}`} display="inline-block" mx="0.5" px="1.5" borderRadius="md" bg={id === openId ? "primary" : "clay.subtle"} color={id === openId ? "white" : "primary"} fontSize="xs" fontWeight="700" lineHeight="1.6" cursor="pointer" verticalAlign="text-top">
              <button type="button" aria-label={`Voir la source ${id}`} onClick={() => toggle(id)}>{id}</button>
            </Box>
          ) : `[${id}]`);
        })}
      </Text>

      {cited.size > sources.length && <Text mt="4" color="warning" fontSize="sm" role="alert">Une citation de cette réponse ne correspond à aucun document. Vérifiez avant d’agir.</Text>}
      <Flex mt="5" align="end" justify="space-between" gap="3" wrap="wrap">
        {sources.length === 0 ? (
          <Text flex="1" minW="14rem" color="muted" fontSize="sm">Cette réponse ne cite aucun document. Ne l’appliquez pas sans vérifier.</Text>
        ) : (
          <Flex as="section" aria-label="Sources de la réponse" gap="2" wrap="wrap" flex="1" minW="0">
            {sources.map((source) => (
              <Button key={source.citation_id} variant="outline" h="auto" maxW="100%" px="3.5" py="2" borderRadius="xl" borderColor={source.citation_id === openId ? "primary" : "border"} aria-expanded={source.citation_id === openId} onClick={() => toggle(source.citation_id)}>
                <Text as="span" color="primary" fontWeight="700">{source.citation_id}</Text>
                <Box minW="0" textAlign="start" fontSize="sm">
                  <Text fontWeight="600" truncate>{source.document_name ?? `Document ${source.document_id}`}</Text>
                  {pageLabel(source) && <Text color="muted" fontWeight="400">{pageLabel(source)}</Text>}
                </Box>
              </Button>
            ))}
          </Flex>
        )}
        <CopyAnswerButton content={message.content} />
      </Flex>
      {openSource && (
        <Box mt="3" px="4" py="3" borderRadius="xl" bg="background">
          <Text dir="auto" fontSize="sm" whiteSpace="pre-line" overflowWrap="anywhere">{openSource.excerpt ? openSource.excerpt + (openSource.excerpt.length >= SOURCE_EXCERPT_MAX_LENGTH ? "…" : "") : "Ce document a été supprimé : son texte n’est plus disponible."}</Text>
        </Box>
      )}
    </Sheet>
  );
}

interface ChatWorkspaceProps {
  /** The conversation to resume, or null to start with a new question. */
  initialSessionId: number | null;
}

export function ChatWorkspace({ initialSessionId }: ChatWorkspaceProps) {
  const { logout, token } = useAuth();
  const [sessionId, setSessionId] = useState(initialSessionId);
  const [messages, setMessages] = useState<ChatMessageResponse[]>([]);
  const [information, setInformation] = useState<ApplicationInformation | null>(null);
  const [question, setQuestion] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(initialSessionId !== null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [reviewedTicket, setReviewedTicket] = useState<TicketResponse | null>(null);
  const [isDraftingTicket, setIsDraftingTicket] = useState(false);
  const latestRef = useRef<HTMLDivElement>(null);
  const handleUnauthorized = useEffectEvent(logout);
  const isSubmitting = pendingQuestion !== null;
  const latestQuestionId = messages.filter((message) => message.role === "user").at(-1)?.id;
  const isHome = messages.length === 0 && !isSubmitting && !information && !isLoading;

  useEffect(() => {
    if (!token || initialSessionId === null) return;
    void listChatMessages(token, initialSessionId)
      .then(setMessages)
      .catch((requestError: unknown) => {
        if (isUnauthorized(requestError)) handleUnauthorized();
        else setError(errorMessage(requestError, "Impossible de charger cette conversation."));
      })
      .finally(() => setIsLoading(false));
  }, [token, initialSessionId]);

  useEffect(() => {
    latestRef.current?.scrollIntoView({ block: "start" });
  }, [latestQuestionId, pendingQuestion, information]);

  async function ask(text: string) {
    const submitted = text.trim();
    if (!token || !submitted || isSubmitting) return;
    setError(null);
    setSuccess(null);
    setQuestion("");
    const localInformation = getApplicationInformation(submitted);
    setInformation(localInformation);
    if (localInformation) return;

    setPendingQuestion(submitted);
    let activeSessionId = sessionId;
    try {
      if (activeSessionId === null) {
        activeSessionId = (await createChatSession(token)).id;
        setSessionId(activeSessionId);
      }
      await submitQuestion(token, activeSessionId, submitted);
      setMessages(await listChatMessages(token, activeSessionId));
    } catch (requestError) {
      if (isUnauthorized(requestError)) logout();
      else {
        setError(errorMessage(requestError, "Impossible de répondre à cette question. Vérifiez que le serveur est démarré."));
        setQuestion(submitted);
      }
    } finally {
      setPendingQuestion(null);
    }
  }

  async function draftTicket() {
    if (!token || sessionId === null) return;
    setIsDraftingTicket(true);
    setError(null);
    setSuccess(null);
    try {
      setReviewedTicket(await createTicketDraft(token, sessionId));
    } catch (requestError) {
      if (isUnauthorized(requestError)) logout();
      else setError(errorMessage(requestError, "Impossible de préparer le ticket."));
    } finally {
      setIsDraftingTicket(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(question);
  }

  function submitOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void ask(question);
  }

  const form = (
    <Sheet asChild px="2" py="2" borderRadius="1.75rem">
      <form onSubmit={submit}>
        <Flex align="end" gap="2">
          <Textarea aria-label="Votre question" dir="auto" autoresize rows={1} maxH="10rem" minH="3rem" px="5" py="3" border="0" outline="none" bg="transparent" fontSize="md" value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={submitOnEnter} placeholder={isHome ? "Décrivez votre problème, اكتب سؤالك, kteb so2alek" : "Une autre question ?"} disabled={isSubmitting} />
          <Button type="submit" aria-label="Demander" colorPalette="clay" h="3rem" px={{ base: "3.5", sm: "6" }} borderRadius="full" disabled={isSubmitting || !question.trim()}><ArrowUp size={18} /><Text as="span" display={{ base: "none", sm: "inline" }}>Demander</Text></Button>
        </Flex>
      </form>
    </Sheet>
  );

  const feedback = <>
    {error && <Box px="4" py="3" borderRadius="xl" bg="surface" role="alert"><Text color="error" fontSize="sm">{error}</Text></Box>}
    {success && <Box px="4" py="3" borderRadius="xl" bg="surface" aria-live="polite"><Text color="success" fontSize="sm">{success}</Text></Box>}
  </>;

  if (isHome) {
    return (
      <Flex as="main" flex="1" minW="0" minH="0" overflowY="auto" px={{ base: "1.25rem", md: "3rem" }} py="2rem">
        <VStack align="stretch" gap="6" w="full" maxW="54rem" m="auto">
          <Box>
            <Heading as="h1" textStyle="hero">Qu’est-ce qui vous bloque ?</Heading>
            <Text mt="4" color="muted" fontSize="lg">Posez votre question en français, en anglais, en arabe ou en darija. La réponse vient des documents du support, avec ses sources.</Text>
          </Box>
          {feedback}
          {form}
          <Flex gap="2" wrap="wrap">
            {applicationInformationPrompts.map((prompt) => <Button key={prompt} size="sm" variant="plain" px="4" borderRadius="full" bg="surface" color="text" _hover={{ color: "primary" }} onClick={() => void ask(prompt)}>{prompt}</Button>)}
          </Flex>
        </VStack>
      </Flex>
    );
  }

  return (
    <Flex as="main" flex="1" minW="0" minH="0" direction="column">
      <Box flex="1" minH="0" overflowY="auto" px={{ base: "1.25rem", md: "3rem" }} py={{ base: "1.25rem", md: "2.5rem" }}>
        <VStack align="stretch" gap="5" maxW="54rem" mx="auto">
          {isLoading && <Flex align="center" gap="3" minH="12rem" color="muted" role="status"><Spinner size="sm" /> Chargement de la conversation</Flex>}
          {messages.map((message) => message.role === "assistant" ? <Answer key={message.id} message={message} /> : (
            <Box key={message.id} ref={message.id === latestQuestionId && !isSubmitting && !information ? latestRef : undefined} pt="2">
              <Question content={message.content} isLatest={message.id === latestQuestionId && !isSubmitting && !information} />
            </Box>
          ))}
          {information && <Box ref={latestRef} pt="2"><Question content={information.question} isLatest /><Sheet mt="5"><Text lineHeight="1.75">{information.answer}</Text></Sheet></Box>}
          {pendingQuestion && <Box ref={latestRef} pt="2"><Question content={pendingQuestion} isLatest /><Flex mt="5" align="center" gap="3" color="muted" role="status"><Spinner size="sm" /> Recherche dans les documents</Flex></Box>}
        </VStack>
      </Box>

      <Box flexShrink="0" px={{ base: "1rem", md: "3rem" }} pb={{ base: "3", md: "6" }} pt="2">
        <VStack align="stretch" gap="3" maxW="54rem" mx="auto">
          {feedback}
          {latestQuestionId !== undefined && !isSubmitting && (
            <Button alignSelf="center" size="sm" variant="plain" px="4" borderRadius="full" bg="surface" color="primary" fontWeight="600" loading={isDraftingTicket} loadingText="Préparation du ticket" onClick={() => void draftTicket()}><TicketPlus size={16} /> Toujours bloqué ? Préparer un ticket</Button>
          )}
          {form}
        </VStack>
      </Box>
      {reviewedTicket && <TicketReviewDialog key={reviewedTicket.id} ticket={reviewedTicket} onClose={(outcome) => { setReviewedTicket(null); if (outcome) setSuccess(outcome); }} />}
    </Flex>
  );
}
