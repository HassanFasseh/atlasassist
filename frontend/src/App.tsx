import {
  Badge,
  Box,
  Button,
  Dialog,
  Flex,
  Heading,
  IconButton,
  Input,
  Menu,
  Spinner,
  Text,
  VStack,
} from "@chakra-ui/react";
import { Eye, FileUp, MoreHorizontal, Trash2 } from "lucide-react";
import { useEffect, useEffectEvent, useState, type ChangeEvent, type FormEvent } from "react";

import { ChatWorkspace } from "./ChatWorkspace";
import { HistoryWorkspace } from "./HistoryWorkspace";
import { PageLayout } from "./PageLayout";
import { Relief } from "./Relief";
import { Sheet } from "./Sheet";
import { ApiError, isUnauthorized } from "./api/client";
import { deleteDocument, getDocumentText, listDocuments, uploadDocument } from "./api/documents";
import type { DocumentResponse, DocumentTextResponse } from "./api/types";
import { useAuth } from "./use-auth";
import { TicketWorkspace } from "./TicketWorkspace";
import { Brand, MobileHeader, WorkspaceNavigation, type Workspace } from "./WorkspaceNavigation";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

const statusLabels: Record<string, string> = { ready: "Prêt", failed: "Échec", processing: "En cours", uploaded: "Envoyé" };

function DocumentStatus({ status }: { status: string }) {
  const colorPalette = status === "ready" ? "green" : status === "failed" ? "red" : "orange";
  return (
    <Badge colorPalette={colorPalette} variant="subtle">
      {statusLabels[status] ?? status}
    </Badge>
  );
}

function DocumentActions({ document, canDelete, onView, onDelete }: { document: DocumentResponse; canDelete: boolean; onView: () => void; onDelete: () => void }) {
  return (
    <Menu.Root positioning={{ placement: "bottom-end" }}>
      <Menu.Trigger asChild>
        <IconButton aria-label={`Actions pour ${document.original_filename}`} title="Actions du document" size="sm" variant="ghost"><MoreHorizontal size={18} /></IconButton>
      </Menu.Trigger>
      <Menu.Positioner>
        <Menu.Content>
          <Menu.Item value="view" onClick={onView}><Eye size={16} /> Voir le texte</Menu.Item>
          {canDelete && <Menu.Item value="delete" color="error" onClick={onDelete}><Trash2 size={16} /> Supprimer</Menu.Item>}
        </Menu.Content>
      </Menu.Positioner>
    </Menu.Root>
  );
}

function DocumentTextDialog({ document, content, error, isLoading, onClose }: { document: DocumentResponse | null; content: DocumentTextResponse | null; error: string | null; isLoading: boolean; onClose: () => void }) {
  return (
    <Dialog.Root open={document !== null} onOpenChange={(details) => !details.open && onClose()} placement="center">
      <Dialog.Backdrop />
      <Dialog.Positioner px={{ base: "1rem", md: "2rem" }}>
        <Dialog.Content maxW="48rem" maxH={{ base: "calc(100dvh - 2rem)", md: "42rem" }} bg="surface" borderColor="border">
          <Dialog.Header><Dialog.Title overflowWrap="anywhere">{document?.original_filename ?? "Document"}</Dialog.Title></Dialog.Header>
          <Dialog.Body overflowY="auto">
            {isLoading ? <Flex minH="12rem" align="center" justify="center" gap="3" color="muted" role="status"><Spinner size="sm" /> Chargement du texte</Flex> : error ? <Text color="error" role="alert">{error}</Text> : content?.extracted_text ? <Text dir="auto" whiteSpace="pre-wrap" overflowWrap="anywhere" fontSize="sm" lineHeight="tall">{content.extracted_text}</Text> : <Box py="6"><Text fontWeight="600">Aucun texte disponible</Text><Text mt="1" color="muted" fontSize="sm">{content?.extraction_error ?? "Ce document ne contient pas de texte lisible."}</Text></Box>}
          </Dialog.Body>
          <Dialog.Footer><Button variant="outline" onClick={onClose}>Fermer</Button></Dialog.Footer>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}

function DeleteDocumentDialog({ document, isDeleting, error, onClose, onConfirm }: { document: DocumentResponse | null; isDeleting: boolean; error: string | null; onClose: () => void; onConfirm: () => void }) {
  return (
    <Dialog.Root open={document !== null} onOpenChange={(details) => !details.open && !isDeleting && onClose()} placement="center">
      <Dialog.Backdrop />
      <Dialog.Positioner px={{ base: "1rem", md: "2rem" }}>
        <Dialog.Content maxW="28rem" bg="surface" borderColor="border">
          <Dialog.Header><Dialog.Title>Supprimer le document ?</Dialog.Title></Dialog.Header>
          <Dialog.Body><Text>Supprimer <Text as="span" fontWeight="700" overflowWrap="anywhere">{document?.original_filename}</Text> de la bibliothèque ?</Text><Text mt="3" color="muted" fontSize="sm">Le fichier et son contenu indexé seront effacés. Cette action est irréversible.</Text>{error && <Text mt="3" color="error" fontSize="sm" role="alert">{error}</Text>}</Dialog.Body>
          <Dialog.Footer><Button variant="outline" disabled={isDeleting} onClick={onClose}>Annuler</Button><Button colorPalette="red" loading={isDeleting} disabled={isDeleting} onClick={onConfirm}><Trash2 size={17} /> Supprimer</Button></Dialog.Footer>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}

function AuthScreen() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await (mode === "login" ? login({ email, password }) : register({ email, password }));
    } catch (requestError) {
      setError(errorMessage(requestError, "AtlasAssist est injoignable. Vérifiez que le serveur est démarré."));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Flex as="main" position="relative" flex="1" minH="0" overflowY="auto" px={{ base: "1.25rem", md: "4rem" }} py="2.5rem">
      <Flex direction={{ base: "column", lg: "row" }} align={{ base: "stretch", lg: "center" }} gap={{ base: "8", lg: "20" }} w="full" maxW="68rem" m="auto">
        <Box flex="1">
          <Brand size="lg" />
          <Text mt="6" maxW="30rem" color="muted" fontSize={{ base: "md", md: "xl" }}>Votre problème informatique, votre langue, une réponse tirée des documents du support.</Text>
        </Box>
        <Sheet w="full" maxW={{ lg: "25rem" }}>
          <Heading as="h1" mb="6" fontSize="2xl" fontWeight="500">{mode === "login" ? "Connexion" : "Créer un compte"}</Heading>

          <form onSubmit={submit}>
            <VStack align="stretch" gap="4">
              <Box>
                <Text asChild display="block" mb="1.5" fontSize="sm" fontWeight="600"><label htmlFor="email">Adresse e-mail</label></Text>
                <Input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? "auth-error" : undefined} required />
              </Box>
              <Box>
                <Text asChild display="block" mb="1.5" fontSize="sm" fontWeight="600"><label htmlFor="password">Mot de passe</label></Text>
                <Input
                  id="password"
                  type="password"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={8}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "auth-error" : undefined}
                  required
                />
              </Box>
              {error && <Text id="auth-error" color="error" fontSize="sm" role="alert">{error}</Text>}
              <Button type="submit" colorPalette="clay" loading={isSubmitting} disabled={isSubmitting}>
                {mode === "login" ? "Se connecter" : "Créer le compte"}
              </Button>
            </VStack>
          </form>

          <Text mt="5" color="muted" fontSize="sm">
            {mode === "login" ? "Pas encore de compte ?" : "Déjà un compte ?"}{" "}
            <Button
              variant="plain"
              color="primary"
              size="sm"
              onClick={() => {
                setMode((currentMode) => (currentMode === "login" ? "register" : "login"));
                setError(null);
              }}
            >
              {mode === "login" ? "Créer un compte" : "Se connecter"}
            </Button>
          </Text>
        </Sheet>
      </Flex>
    </Flex>
  );
}

function DocumentWorkspace() {
  const { logout, token, user } = useAuth();
  const [documents, setDocuments] = useState<DocumentResponse[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isShared, setIsShared] = useState(false);
  const isTechnician = user?.role === "technician";
  const [isLoading, setIsLoading] = useState(true);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const isUploading = uploadingName !== null;
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [viewedDocument, setViewedDocument] = useState<DocumentResponse | null>(null);
  const [documentText, setDocumentText] = useState<DocumentTextResponse | null>(null);
  const [documentTextError, setDocumentTextError] = useState<string | null>(null);
  const [isLoadingDocumentText, setIsLoadingDocumentText] = useState(false);
  const [documentPendingDeletion, setDocumentPendingDeletion] = useState<DocumentResponse | null>(null);
  const [isDeletingDocument, setIsDeletingDocument] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const handleUnauthorized = useEffectEvent(logout);

  useEffect(() => {
    if (!token) return;

    void listDocuments(token)
      .then(setDocuments)
      .catch((requestError: unknown) => {
        if (isUnauthorized(requestError)) handleUnauthorized();
        else setError(errorMessage(requestError, "Impossible de charger les documents. Vérifiez que le serveur est démarré."));
      })
      .finally(() => setIsLoading(false));
  }, [token]);

  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    setSelectedFiles(Array.from(event.target.files ?? []));
    setError(null);
    setSuccess(null);
  }

  async function submitUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || selectedFiles.length === 0) return;
    const input = event.currentTarget.elements.namedItem("document") as HTMLInputElement;
    const failures: string[] = [];
    let imported = 0;
    setError(null);
    setSuccess(null);
    for (const file of selectedFiles) {
      setUploadingName(file.name);
      try {
        const document = await uploadDocument(token, file, isTechnician && isShared);
        setDocuments((currentDocuments) => [document, ...currentDocuments]);
        if (document.status === "ready") imported += 1;
        else failures.push(`${file.name} : aucun texte exploitable, ou erreur de traitement.`);
      } catch (requestError) {
        if (isUnauthorized(requestError)) {
          logout();
          return;
        }
        failures.push(`${file.name} : ${errorMessage(requestError, "le serveur est injoignable.")}`);
      }
    }
    setUploadingName(null);
    setSelectedFiles([]);
    input.value = "";
    if (imported > 0) setSuccess(imported === 1 ? "1 document est prêt." : `${imported} documents sont prêts.`);
    if (failures.length > 0) setError(failures.join("\n"));
  }

  async function viewDocument(document: DocumentResponse) {
    if (!token) return;
    setViewedDocument(document);
    setDocumentText(null);
    setDocumentTextError(null);
    setIsLoadingDocumentText(true);
    try {
      setDocumentText(await getDocumentText(token, document.id));
    } catch (requestError) {
      if (isUnauthorized(requestError)) logout();
      else setDocumentTextError(errorMessage(requestError, "Impossible de charger le texte."));
    } finally {
      setIsLoadingDocumentText(false);
    }
  }

  async function confirmDeleteDocument() {
    if (!token || !documentPendingDeletion) return;
    const document = documentPendingDeletion;
    setIsDeletingDocument(true);
    setDeleteError(null);
    try {
      await deleteDocument(token, document.id);
      setDocuments((currentDocuments) => currentDocuments.filter((currentDocument) => currentDocument.id !== document.id));
      setDocumentPendingDeletion(null);
      setSuccess(`${document.original_filename} a été supprimé.`);
    } catch (requestError) {
      if (isUnauthorized(requestError)) logout();
      else setDeleteError(errorMessage(requestError, "Impossible de supprimer ce document."));
    } finally {
      setIsDeletingDocument(false);
    }
  }

  return (
    <PageLayout title="Documents" description={`Connecté en tant que ${user?.email ?? ""}`}>
          <Sheet>
              <form onSubmit={submitUpload}>
                <Flex direction={{ base: "column", sm: "row" }} align={{ base: "stretch", sm: "end" }} gap="3">
                  <Box flex="1">
                    <Text asChild display="block" mb="1.5" fontSize="sm" fontWeight="600"><label htmlFor="document">Ajouter des documents</label></Text>
                    <Input
                      id="document"
                      name="document"
                      type="file"
                      h="auto"
                      py="1.5"
                      ps="1.5"
                      multiple
                      accept=".pdf,.txt,.md,.docx,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={selectFile}
                      disabled={isUploading}
                      aria-describedby="document-help document-feedback"
                      required
                    />
                  </Box>
                  <Button type="submit" colorPalette="clay" loading={isUploading} disabled={selectedFiles.length === 0 || isUploading}>
                    <FileUp size={18} /> Importer
                  </Button>
                </Flex>
                {isTechnician && (
                  <Text asChild display="flex" alignItems="center" gap="2" mt="3" fontSize="sm">
                    <label>
                      <input type="checkbox" checked={isShared} disabled={isUploading} onChange={(event) => setIsShared(event.target.checked)} />
                      Partager avec tous les employés
                    </label>
                  </Text>
                )}
              </form>
              <Text id="document-help" mt="3" color="muted" fontSize="sm">PDF, TXT, Markdown ou DOCX. Vous pouvez en choisir plusieurs.</Text>
              <Box id="document-feedback" mt="3" aria-live="polite" aria-atomic="true">
                {isUploading && <Text color="muted" fontSize="sm">Import de {uploadingName} en cours. Cela peut prendre une minute.</Text>}
                {success && <Text color="success" fontSize="sm">{success}</Text>}
                {error && <Text color="error" fontSize="sm" whiteSpace="pre-line" role="alert">{error}</Text>}
              </Box>
          </Sheet>

          <Box>
            <Flex align="baseline" justify="space-between" gap="4">
              <Heading fontSize="2xl" fontWeight="400">Bibliothèque</Heading>
              {!isLoading && <Text color="muted" fontSize="sm">{documents.length} {documents.length === 1 ? "document" : "documents"}</Text>}
            </Flex>
            {isLoading ? (
              <Flex minH="8rem" align="center" gap="3" color="muted" role="status"><Spinner size="sm" /> Chargement des documents</Flex>
            ) : documents.length === 0 ? (
              <Sheet mt="4"><Text fontWeight="600">La bibliothèque est vide</Text><Text mt="1" color="muted" fontSize="sm">Importez un document pour obtenir des réponses.</Text></Sheet>
            ) : (
              <Sheet mt="4" py="2">
                {documents.map((document) => (
                  <Flex key={document.id} align={{ base: "start", sm: "center" }} justify="space-between" gap="4" py="4" borderBottomWidth="1px" borderColor="border" _last={{ borderBottomWidth: "0" }}>
                    <Box minW="0">
                      <Text fontWeight="600" overflowWrap="anywhere">{document.original_filename}</Text>
                      <Text mt="1" color="muted" fontSize="sm">
                        {(document.file_size_bytes / 1024).toFixed(1)} Ko · {new Date(document.created_at).toLocaleDateString("fr-FR")}
                      </Text>
                    </Box>
                    <Flex align="center" gap="2" flexShrink="0">
                      {document.is_shared && <Badge colorPalette="blue" variant="subtle">Partagé</Badge>}
                      <DocumentStatus status={document.status} />
                      <DocumentActions document={document} canDelete={document.user_id === user?.id || (document.is_shared && isTechnician)} onView={() => void viewDocument(document)} onDelete={() => { setDeleteError(null); setDocumentPendingDeletion(document); }} />
                    </Flex>
                  </Flex>
                ))}
              </Sheet>
            )}
          </Box>
      <DocumentTextDialog document={viewedDocument} content={documentText} error={documentTextError} isLoading={isLoadingDocumentText} onClose={() => setViewedDocument(null)} />
      <DeleteDocumentDialog document={documentPendingDeletion} isDeleting={isDeletingDocument} error={deleteError} onClose={() => setDocumentPendingDeletion(null)} onConfirm={() => void confirmDeleteDocument()} />
    </PageLayout>
  );
}

export function App() {
  const { isLoading, user } = useAuth();
  const [activeWorkspace, setActiveWorkspace] = useState<Workspace>("chat");
  // A new key restarts the chat screen, even when the same choice is made twice.
  const [chat, setChat] = useState<{ key: number; sessionId: number | null }>({ key: 0, sessionId: null });

  function openChat(sessionId: number | null) {
    setChat((current) => ({ key: current.key + 1, sessionId }));
    setActiveWorkspace("chat");
  }

  return (
    <Flex h="100dvh" direction="column" bg="background" color="text" overflow="hidden">
      <Relief />
      {isLoading ? (
        <Flex position="relative" flex="1" align="center" justify="center" gap="3" color="muted" role="status"><Spinner size="sm" /> Reprise de votre session</Flex>
      ) : !user ? <AuthScreen /> : (
        <>
          <MobileHeader />
          <Flex position="relative" flex="1" minH="0" direction={{ base: "column", md: "row" }}>
            <WorkspaceNavigation activeWorkspace={activeWorkspace} onSelect={(workspace) => workspace === "chat" ? openChat(null) : setActiveWorkspace(workspace)} />
            {activeWorkspace === "documents" ? <DocumentWorkspace /> : activeWorkspace === "tickets" ? <TicketWorkspace /> : activeWorkspace === "history" ? <HistoryWorkspace onOpenSession={openChat} /> : <ChatWorkspace key={chat.key} initialSessionId={chat.sessionId} />}
          </Flex>
        </>
      )}
    </Flex>
  );
}
