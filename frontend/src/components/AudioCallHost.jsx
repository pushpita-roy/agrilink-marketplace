import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { useRealtime } from "../context/RealtimeContext";

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remaining = (seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remaining}`;
}

export default function AudioCallHost() {
  const realtime = useRealtime();
  const call = realtime?.audioCall;
  const remoteAudioRef = useRef(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = call?.remoteStream || null;
      if (call?.remoteStream) remoteAudioRef.current.play().catch(() => {});
    }
  }, [call?.remoteStream]);

  useEffect(() => {
    if (!call?.startedAt || call.status !== "active") {
      const timeout = window.setTimeout(() => setElapsedSeconds(0), 0);
      return () => window.clearTimeout(timeout);
    }
    const updateDuration = () => setElapsedSeconds(Math.max(0, Math.floor((Date.now() - call.startedAt) / 1000)));
    updateDuration();
    const interval = window.setInterval(updateDuration, 1000);
    return () => window.clearInterval(interval);
  }, [call?.startedAt, call?.status]);

  if (!call) return null;

  const isIncoming = call.direction === "incoming" && call.status === "incoming";
  const isActive = call.status === "active";
  const statusText = isIncoming
    ? "Incoming audio call"
    : isActive
      ? formatDuration(elapsedSeconds)
      : call.status === "ringing"
        ? "Calling…"
        : "Connecting…";

  return (
    <aside
      role="dialog"
      aria-label={isIncoming ? `Incoming call from ${call.peerName}` : `Audio call with ${call.peerName}`}
      aria-modal="false"
      style={{
        position: "fixed",
        zIndex: 1400,
        right: 18,
        bottom: 18,
        width: "min(370px, calc(100vw - 28px))",
        padding: 18,
        border: "1px solid #d1fae5",
        borderRadius: 18,
        background: "#fff",
        boxShadow: "0 18px 55px rgba(15, 23, 42, .25)",
        color: "#111827",
      }}
    >
      <audio ref={remoteAudioRef} autoPlay playsInline style={{ display: "none" }} />
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ display: "grid", placeItems: "center", width: 46, height: 46, borderRadius: 15, color: "#166534", background: "#dcfce7" }}>
          <Phone size={21} />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <strong style={{ display: "block", fontSize: ".98rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{call.peerName}</strong>
          <span style={{ display: "block", marginTop: 3, color: isActive ? "#15803d" : "#64748b", fontSize: ".82rem" }}>{statusText}</span>
        </div>
      </div>
      {realtime.audioCallError && <p role="alert" style={{ margin: "12px 0 0", color: "#b91c1c", fontSize: ".82rem", lineHeight: 1.4 }}>{realtime.audioCallError}</p>}
      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        {isIncoming ? (
          <>
            <button type="button" onClick={realtime.rejectAudioCall} style={{ ...actionButton, background: "#fee2e2", color: "#b91c1c" }}><PhoneOff size={17} /> Decline</button>
            <button type="button" onClick={realtime.acceptAudioCall} style={{ ...actionButton, background: "#166534", color: "#fff" }}><Phone size={17} /> Answer</button>
          </>
        ) : (
          <>
            {isActive && <button type="button" onClick={realtime.toggleAudioMute} style={{ ...actionButton, background: call.muted ? "#e2e8f0" : "#f1f5f9", color: "#334155" }}>{call.muted ? <MicOff size={17} /> : <Mic size={17} />}{call.muted ? "Unmute" : "Mute"}</button>}
            <button type="button" onClick={realtime.endAudioCall} style={{ ...actionButton, background: "#dc2626", color: "#fff" }}><PhoneOff size={17} /> {isActive ? "End call" : "Cancel"}</button>
          </>
        )}
      </div>
    </aside>
  );
}

const actionButton = {
  display: "inline-flex",
  flex: 1,
  alignItems: "center",
  justifyContent: "center",
  gap: 7,
  minHeight: 42,
  padding: "8px 12px",
  border: 0,
  borderRadius: 10,
  fontWeight: 750,
  cursor: "pointer",
};
