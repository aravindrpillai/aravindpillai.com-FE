import { BookOpen, FileSearch, FileText, HeartPulse, ListChecks, MessageSquareText, Quote, RotateCcw, Wallet, ClipboardList } from "lucide-react";
import type { AppMeta } from "./PlaygroundGate";

/** What the access gate shows for each playground app. Codes + free-trial switch: admin panel -> Playground. */
export const EXAMPREP: AppMeta = {
  title: "ExamPrep",
  tagline: "Turn any document into a multiple-choice quiz and practise until you know it.",
  icon: BookOpen,
  description:
    "Upload your notes or study material and ExamPrep writes a multiple-choice quiz from it. Practise as often as you like, see which answers you got wrong, and keep going until the material sticks.",
  features: [
    { icon: FileText, title: "From your own material", text: "PDF, Word, text or Markdown files become a ready-to-take quiz." },
    { icon: ListChecks, title: "Multiple-choice practice", text: "Answer question by question and see your score as you go." },
    { icon: RotateCcw, title: "Save and come back", text: "Download a quiz as a file and load it again any time." },
  ],
};

export const FILE_ANALYSER: AppMeta = {
  title: "File Analyser",
  tagline: "Upload documents and ask questions — answers cite the file they came from.",
  icon: FileSearch,
  description:
    "Drop in one or more documents and ask questions in plain language. File Analyser reads them for you and answers with references, so you can check every answer against the source.",
  features: [
    { icon: FileText, title: "Several files at once", text: "Ask across a whole set of documents, not just one." },
    { icon: MessageSquareText, title: "Plain-language questions", text: "No search syntax: ask the way you would ask a colleague." },
    { icon: Quote, title: "Cited answers", text: "Each answer names the file it came from." },
  ],
};

export const FINANCE: AppMeta = {
  title: "FinanceAI",
  tagline: "Answer a short questionnaire and get a personalised financial health report.",
  icon: Wallet,
  description:
    "Tell FinanceAI about your income, spending, savings and goals through a short questionnaire. It builds a report on where you stand and what you could do next.",
  features: [
    { icon: ClipboardList, title: "Short questionnaire", text: "A few minutes of questions about your money and goals." },
    { icon: HeartPulse, title: "Financial health report", text: "A clear picture of your strengths and weak spots." },
    { icon: ListChecks, title: "Next steps", text: "Practical suggestions tailored to your answers." },
  ],
};
