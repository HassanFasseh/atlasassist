export interface ApplicationInformation {
  question: string;
  answer: string;
}

const applicationInformationByQuestion: Record<string, string> = {
  "qu'est-ce qu'atlasassist": "AtlasAssist aide les employés à résoudre leurs problèmes informatiques. Il cherche dans les documents du support et répond en citant ses sources.",
  "que puis-je faire ici": "Poser une question en français, en anglais, en arabe ou en darija, vérifier les documents cités, puis préparer un ticket si le problème persiste. Le ticket n'est créé qu'après votre confirmation.",
  "qui a créé cette application": "AtlasAssist est une adaptation de DDRAG, un projet open source créé par Dino Rey Barliso et publié sous licence MIT.",
};

export const applicationInformationPrompts = [
  "Qu'est-ce qu'AtlasAssist ?",
  "Que puis-je faire ici ?",
  "Qui a créé cette application ?",
] as const;

function normalizeQuestion(question: string): string {
  return question.trim().toLowerCase().replace(/’/g, "'").replace(/[\s?!.]+$/, "").replace(/\s+/g, " ");
}

export function getApplicationInformation(question: string): ApplicationInformation | null {
  const answer = applicationInformationByQuestion[normalizeQuestion(question)];
  return answer ? { question: question.trim(), answer } : null;
}
