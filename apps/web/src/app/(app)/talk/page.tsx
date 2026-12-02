"use client";

import { Suspense, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { TalkExperience } from "@/components/talk/talk-experience";
import CasesPage from "../cases/page";

function TalkInner() {
  const params = useSearchParams();
  const c = params.get("c") || undefined;
  const caseId = params.get("case") || undefined;
  const fresh = params.get("new") || "";
  const adopted = useRef<string | null>(null);
  const keyRef = useRef("");

  // Remount on conversation switch / "New conversation", but not when the
  // current chat just received its server id (that would wipe the live reply).
  const nextKey = c && c === adopted.current ? keyRef.current : `${c || `new-${fresh}`}:${caseId || ""}`;
  keyRef.current = nextKey;

  if (!c && !caseId && !params.has("new")) return <CasesPage />;

  return (
    <TalkExperience
      key={nextKey}
      conversationId={c && c !== adopted.current ? c : undefined}
      caseId={caseId}
      onConversationCreated={(id) => {
        adopted.current = id;
      }}
    />
  );
}

export default function TalkPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-muted">Opening A.T.A.…</div>}>
      <TalkInner />
    </Suspense>
  );
}
