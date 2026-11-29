import AIUsersCard from "./AIUsersCard";

export default function AISettingsTab() {
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        AI provider settings (API keys, models, max tokens, temperature, top_p, system prompt) are read by every app
        from the backend env file: <code className="font-mono">ANTHROPIC_API_KEY</code> /{" "}
        <code className="font-mono">OPENAI_API_KEY</code> and <code className="font-mono">AI_CLAUDE_*</code> /{" "}
        <code className="font-mono">AI_OPENAI_*</code> in .env.prod / .env.local. Restart the backend after changing them.
      </p>
      <AIUsersCard />
    </div>
  );
}
