import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import {
  getGame,
  hostCanStartGame,
  isValidRoomCode,
  normalizeRoomCode,
  type ChatMessage,
  type RoomLeftReason,
  type RoomPreview,
  type RoomSettings,
  type RoomState,
} from "@nakamagames/shared";
import { useAuth } from "../../auth/useAuth";
import { errorMessage, roomActions, type ActionError } from "../../realtime/roomActions";
import { socketStore, useSocketState } from "../../realtime/socketStore";
import { ChatPanel } from "./ChatPanel";
import { GUEST_NAME_KEY, GuestJoinForm } from "./GuestJoinForm";
import { InviteBox } from "./InviteBox";
import { PlayerList } from "./PlayerList";
import { RoomSettingsPanel } from "./RoomSettingsPanel";

const CHAT_LIMIT = 100;

export function RoomPage() {
  const params = useParams();
  const code = normalizeRoomCode(params.code ?? "");
  if (!isValidRoomCode(code)) return <Problem message="Ce code de salon n'est pas valide." />;
  // Adresse canonique (« /salon/abc-123 » → « /salon/ABC123 ») : un seul format partout.
  if (params.code !== code) return <Navigate to={`/salon/${code}`} replace />;
  return <Room key={code} code={code} />;
}

function Problem({ message, children }: { message: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <p className="text-lg">{message}</p>
      {children}
      <Link to="/" className="text-violet-400 underline hover:text-violet-300">
        Retour à l'accueil
      </Link>
    </div>
  );
}

function Room({ code }: { code: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { socket, connected } = useSocketState();

  const [guestName, setGuestName] = useState<string | null>(() =>
    localStorage.getItem(GUEST_NAME_KEY),
  );
  const [preview, setPreview] = useState<RoomPreview | "not_found" | null>(null);
  const [joined, setJoined] = useState<{ state: RoomState; you: string } | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<ActionError | null>(null);
  const [left, setLeft] = useState<RoomLeftReason | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const needsGuestName = user === null && !guestName;

  // Invité sans pseudo : on affiche l'aperçu du salon avec le formulaire.
  useEffect(() => {
    if (!needsGuestName) return;
    let active = true;
    fetch(`/api/rooms/${code}`)
      .then(async (r) => (r.ok ? ((await r.json()) as RoomPreview) : "not_found"))
      .then((p) => active && setPreview(p))
      .catch(() => active && setPreview("not_found"));
    return () => {
      active = false;
    };
  }, [code, needsGuestName]);

  // Entrée dans le salon (et ré-entrée automatique après une coupure réseau).
  useEffect(() => {
    if (!socket || !connected || user === undefined || left) return;
    if (!user && !guestName) return;
    let active = true;
    void roomActions(socket)
      .join(code, user ? undefined : (guestName ?? undefined))
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          setJoined({ state: res.state, you: res.you });
          setChat(res.chat);
          setError(null);
          socketStore.setCurrentRoom(code);
        } else {
          setError(res.error);
        }
      });
    return () => {
      active = false;
    };
  }, [socket, connected, user, guestName, code, left]);

  // Mises à jour en direct.
  useEffect(() => {
    if (!socket) return;
    const onState = (state: RoomState) => {
      if (state.code === code) setJoined((j) => (j ? { ...j, state } : j));
    };
    const onChat = (message: ChatMessage) => setChat((c) => [...c, message].slice(-CHAT_LIMIT));
    const onLeft = ({ code: c, reason }: { code: string; reason: RoomLeftReason }) => {
      if (c !== code) return;
      setLeft(reason);
      setJoined(null);
    };
    socket.on("room:state", onState);
    socket.on("chat:message", onChat);
    socket.on("room:left", onLeft);
    return () => {
      socket.off("room:state", onState);
      socket.off("chat:message", onChat);
      socket.off("room:left", onLeft);
    };
  }, [socket, code]);

  // --- Écrans particuliers ---
  if (left === "kicked") return <Problem message="Tu as été exclu de ce salon." />;
  if (left === "replaced") {
    return (
      <Problem message="Ce salon est ouvert dans un autre onglet ou appareil.">
        <button
          type="button"
          onClick={() => setLeft(null)}
          className="rounded-lg bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500"
        >
          Jouer ici
        </button>
      </Problem>
    );
  }
  if (error && !joined) {
    return (
      <Problem message={errorMessage(error)}>
        {error === "invalid" && user === null && (
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem(GUEST_NAME_KEY);
              setGuestName(null);
              setError(null);
            }}
            className="text-sm underline"
          >
            Changer de pseudo
          </button>
        )}
      </Problem>
    );
  }
  if (needsGuestName) {
    if (preview === "not_found") return <Problem message={errorMessage("not_found")} />;
    if (!preview) return null;
    return <GuestJoinForm preview={preview} onSubmit={setGuestName} />;
  }
  if (!joined) return <p className="py-16 text-center text-zinc-400">Connexion au salon…</p>;

  // --- Salon ---
  const { state, you } = joined;
  const isHost = state.hostId === you;
  const canStart = hostCanStartGame(state);
  const game = getGame(state.gameId);
  const actions = socket ? roomActions(socket) : null;

  async function run(action: Promise<{ ok: boolean; error?: ActionError }> | undefined) {
    const res = await action;
    setNotice(res && !res.ok && res.error ? errorMessage(res.error) : null);
  }

  async function leave() {
    await actions?.leave();
    socketStore.setCurrentRoom(null);
    navigate("/");
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">
          {game?.emoji} {game?.name}
        </h1>
        <button
          type="button"
          onClick={() => void leave()}
          className="rounded-lg bg-zinc-800 px-3 py-1.5 text-sm font-medium transition hover:bg-zinc-700"
        >
          Quitter le salon
        </button>
      </header>

      {!connected && (
        <p role="status" className="rounded-lg bg-amber-950/60 px-3 py-2 text-sm text-amber-200">
          Connexion perdue, reconnexion en cours… Ta place est gardée 30 secondes.
        </p>
      )}
      {notice && (
        <p role="alert" className="text-sm text-red-400">
          {notice}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-4">
          <section className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-zinc-700 p-6 text-center">
            <p className="text-zinc-300">
              {!canStart
                ? isHost
                  ? "En invité, tu ne peux pas lancer de partie. Nomme hôte un joueur connecté avec Discord, ou connecte-toi."
                  : "L'hôte est un invité : il doit passer le rôle à un joueur connecté avec Discord pour lancer la partie."
                : isHost
                  ? "Quand tout le monde est là, lance la partie !"
                  : "En attente de l'hôte pour lancer la partie…"}
            </p>
            {isHost && canStart && (
              <button
                type="button"
                disabled
                className="rounded-lg bg-violet-600 px-5 py-2.5 font-semibold text-white opacity-50"
              >
                Lancer la partie
              </button>
            )}
            <p className="text-xs text-zinc-500">Le quiz arrive très bientôt.</p>
          </section>
          <PlayerList
            state={state}
            you={you}
            onKick={(id) => void run(actions?.kick(id))}
            onMakeHost={(id) => void run(actions?.transferHost(id))}
          />
        </div>

        <div className="flex flex-col gap-4">
          <InviteBox code={state.code} />
          <ChatPanel
            messages={chat}
            you={you}
            onSend={async (text) => {
              const res = await actions?.chat(text);
              return res && !res.ok ? errorMessage(res.error) : null;
            }}
          />
          <RoomSettingsPanel
            state={state}
            isHost={isHost}
            onChange={(patch: Partial<RoomSettings>) => void run(actions?.settings(patch))}
          />
        </div>
      </div>
    </div>
  );
}
