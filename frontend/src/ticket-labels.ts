import type { TicketContent } from "./api/types";

export const categoryLabels: Record<TicketContent["category"], string> = {
  account: "Compte et accès",
  hardware: "Matériel",
  software: "Logiciel",
  network: "Réseau",
  security: "Sécurité",
  other: "Autre",
};

export const priorityLabels: Record<TicketContent["priority"], string> = {
  low: "Basse",
  medium: "Moyenne",
  high: "Haute",
};
