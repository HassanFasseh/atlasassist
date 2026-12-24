import { apiRequest, apiRequestWithoutResponse } from "./client";
import type { TicketContent, TicketResponse } from "./types";

const jsonHeaders = { "Content-Type": "application/json" };

export function listTickets(token: string): Promise<TicketResponse[]> {
  return apiRequest<TicketResponse[]>("/tickets", { token });
}

export function createTicketDraft(token: string, sessionId: number): Promise<TicketResponse> {
  return apiRequest<TicketResponse>("/tickets/drafts", {
    method: "POST",
    token,
    body: JSON.stringify({ session_id: sessionId }),
    headers: jsonHeaders,
  });
}

export function saveTicketDraft(token: string, ticketId: number, content: TicketContent): Promise<TicketResponse> {
  return apiRequest<TicketResponse>(`/tickets/${ticketId}`, {
    method: "PUT",
    token,
    body: JSON.stringify(content),
    headers: jsonHeaders,
  });
}

export function confirmTicket(token: string, ticketId: number, content: TicketContent): Promise<TicketResponse> {
  return apiRequest<TicketResponse>(`/tickets/${ticketId}/confirm`, {
    method: "POST",
    token,
    body: JSON.stringify(content),
    headers: jsonHeaders,
  });
}

export function discardTicketDraft(token: string, ticketId: number): Promise<void> {
  return apiRequestWithoutResponse(`/tickets/${ticketId}`, { method: "DELETE", token });
}
