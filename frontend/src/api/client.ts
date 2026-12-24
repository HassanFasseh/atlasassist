export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface ApiErrorResponse {
  // FastAPI sends a list instead of a string when a field is invalid.
  detail?: unknown;
}

const translatedDetails: Record<string, string> = {
  "A duplicate document was already uploaded by this user": "ce document est déjà dans votre bibliothèque. S’il est en échec, supprimez-le puis réessayez.",
  "An account with this email already exists": "Un compte existe déjà avec cette adresse.",
  "Invalid email or password": "Adresse e-mail ou mot de passe incorrect.",
  "Unsupported document type": "format non pris en charge.",
  "Uploaded file is empty": "le fichier est vide.",
  "Query embedding failed": "Le modèle de recherche ne répond pas. Vérifiez qu’Ollama est démarré.",
  "Generation failed": "Le modèle de réponse ne répond pas. Vérifiez qu’Ollama est démarré.",
  "Ticket drafting failed": "Le brouillon n’a pas pu être rédigé. Réessayez.",
  "Ticket is already created": "Ce ticket est déjà créé.",
};

function detailMessage(detail: unknown): string {
  if (typeof detail !== "string") return "La demande a été refusée. Vérifiez les champs saisis.";
  const sizeLimit = /exceeds the (\d+) MB size limit/.exec(detail);
  if (sizeLimit) return `le fichier dépasse la limite de ${sizeLimit[1]} Mo.`;
  return translatedDetails[detail] ?? detail;
}

interface ApiRequestOptions extends Omit<RequestInit, "body" | "headers"> {
  body?: BodyInit | null;
  headers?: HeadersInit;
  token?: string;
}

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { token, headers, ...requestOptions } = options;
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...requestOptions,
    headers: {
      ...headers,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  if (!response.ok) {
    const error = (await response.json().catch(() => ({}))) as ApiErrorResponse;
    throw new ApiError(response.status, detailMessage(error.detail));
  }

  return (await response.json()) as T;
}

export async function apiRequestWithoutResponse(path: string, options: ApiRequestOptions = {}): Promise<void> {
  const { token, headers, ...requestOptions } = options;
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...requestOptions,
    headers: {
      ...headers,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  if (!response.ok) {
    const error = (await response.json().catch(() => ({}))) as ApiErrorResponse;
    throw new ApiError(response.status, detailMessage(error.detail));
  }
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}