import type { Metadata } from "next";
import { ChatbotView } from "@/components/chatbot/chatbot-view";
import { getCurrentUser } from "@/lib/auth/dal";
import { configuredAiProvider } from "@/server/chatbot/engine";

export const metadata: Metadata = { title: "Chatbot" };

export default async function ChatbotPage() {
  const user = await getCurrentUser();
  return <ChatbotView userId={user.id} userName={user.name} provider={configuredAiProvider()} />;
}
