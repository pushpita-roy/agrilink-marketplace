/* eslint-disable react-hooks/set-state-in-effect, react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import { AuthContext } from "./AuthContext";
import axiosClient from "../api/axiosClient";

const RealtimeContext = createContext(null);
const configuredApiUrl = import.meta.env.VITE_API_URL;
const socketUrl = import.meta.env.VITE_SOCKET_URL || (configuredApiUrl
  ? configuredApiUrl.replace(/\/api\/?$/, "")
  : import.meta.env.PROD ? window.location.origin : "http://localhost:5000");

export function RealtimeProvider({ children }) {
  const { user, isAuthenticated } = useContext(AuthContext);
  const [socket, setSocket] = useState(null);
  const [connectionState, setConnectionState] = useState("offline");
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastNotification, setLastNotification] = useState(null);
  const [messageToasts, setMessageToasts] = useState([]);
  const [presenceByUser, setPresenceByUser] = useState({});
  const [audioCall, setAudioCall] = useState(null);
  const [audioCallError, setAudioCallError] = useState("");
  const [cartCount, setCartCount] = useState(0);
  const [cartRemovalAlert, setCartRemovalAlert] = useState(null);
  const socketRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const localStreamRef = useRef(null);
  const pendingIceCandidatesRef = useRef([]);
  const audioCallRef = useRef(null);

  const setCallSnapshot = useCallback((next) => {
    audioCallRef.current = next;
    setAudioCall(next);
  }, []);

  const updateCallSnapshot = useCallback((changes) => {
    const current = audioCallRef.current;
    if (!current) return null;
    const next = { ...current, ...changes };
    audioCallRef.current = next;
    setAudioCall(next);
    return next;
  }, []);

  const stopLocalAudio = useCallback(() => {
    if (peerConnectionRef.current) {
      peerConnectionRef.current.ontrack = null;
      peerConnectionRef.current.onicecandidate = null;
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    pendingIceCandidatesRef.current = [];
  }, []);

  const clearAudioCall = useCallback(() => {
    stopLocalAudio();
    audioCallRef.current = null;
    setAudioCall(null);
    setAudioCallError("");
  }, [stopLocalAudio]);

  const createPeerConnection = useCallback((callId) => {
    if (peerConnectionRef.current) return peerConnectionRef.current;
    if (!localStreamRef.current) throw new Error("Microphone access is required to join the call.");

    const peerConnection = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    localStreamRef.current.getAudioTracks().forEach((track) => peerConnection.addTrack(track, localStreamRef.current));
    peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
          socketRef.current?.emit("call:signal", {
          call_id: callId,
          signal: { type: "candidate", candidate: event.candidate.toJSON() },
        });
      }
    };
    peerConnection.ontrack = (event) => {
      updateCallSnapshot({ remoteStream: event.streams[0], status: "active", startedAt: Date.now() });
    };
    peerConnection.onconnectionstatechange = () => {
      if (peerConnection.connectionState === "connected") {
        updateCallSnapshot({ status: "active", startedAt: audioCallRef.current?.startedAt || Date.now() });
      } else if (peerConnection.connectionState === "failed") {
        setAudioCallError("The audio connection failed. Try again from a network with direct or TURN connectivity.");
      }
    };
    peerConnectionRef.current = peerConnection;
    return peerConnection;
  }, [updateCallSnapshot]);

  const startAudioCall = useCallback(async (contact) => {
    const liveSocket = socketRef.current;
    if (!liveSocket?.connected) throw new Error("The live messaging connection is unavailable.");
    if (audioCallRef.current) throw new Error("Finish the current audio call before starting another.");
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Audio calls require a secure browser context and microphone access.");
    setAudioCallError("");
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;
      setCallSnapshot({
        callId: null,
        peerId: Number(contact.user_id),
        peerName: contact.full_name,
        direction: "outgoing",
        status: "ringing",
        muted: false,
        localStream: stream,
        remoteStream: null,
        startedAt: null,
      });
      const acknowledgement = await new Promise((resolve) => {
        liveSocket.timeout(8000).emit("call:invite", { receiver_id: Number(contact.user_id) }, (error, response) => {
          resolve(error ? { success: false, message: "The other person could not be reached." } : response);
        });
      });
      if (!acknowledgement?.success) throw new Error(acknowledgement?.message || "Could not start the call.");
      if (audioCallRef.current?.direction !== "outgoing" || Number(audioCallRef.current?.peerId) !== Number(contact.user_id)) {
        liveSocket.emit("call:end", { call_id: acknowledgement.call_id });
        return;
      }
      updateCallSnapshot({ callId: acknowledgement.call_id, peerId: Number(acknowledgement.receiver_id), peerName: acknowledgement.receiver_name || contact.full_name });
    } catch (error) {
      if (!audioCallRef.current?.callId) clearAudioCall();
      throw error;
    }
  }, [setCallSnapshot, updateCallSnapshot, clearAudioCall]);

  const acceptAudioCall = useCallback(async () => {
    const current = audioCallRef.current;
    const liveSocket = socketRef.current;
    if (!liveSocket?.connected || !current || current.direction !== "incoming") return;
    setAudioCallError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Audio calls require a secure browser context and microphone access.");
      localStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      updateCallSnapshot({ status: "connecting", localStream: localStreamRef.current });
      createPeerConnection(current.callId);
      const acknowledgement = await new Promise((resolve) => {
        liveSocket.timeout(8000).emit("call:accept", { call_id: current.callId }, (error, response) => {
          resolve(error ? { success: false, message: "Could not answer the call." } : response);
        });
      });
      if (!acknowledgement?.success) throw new Error(acknowledgement?.message || "This call is no longer available.");
    } catch (error) {
      stopLocalAudio();
      updateCallSnapshot({ status: "incoming", localStream: null });
      setAudioCallError(error.message || "Microphone access is unavailable.");
    }
  }, [createPeerConnection, updateCallSnapshot, stopLocalAudio]);

  const rejectAudioCall = useCallback(() => {
    const current = audioCallRef.current;
    if (current?.callId) socketRef.current?.emit("call:reject", { call_id: current.callId });
    clearAudioCall();
  }, [clearAudioCall]);

  const endAudioCall = useCallback(() => {
    const current = audioCallRef.current;
    if (current?.callId) socketRef.current?.emit("call:end", { call_id: current.callId });
    clearAudioCall();
  }, [clearAudioCall]);

  const toggleAudioMute = useCallback(() => {
    const current = audioCallRef.current;
    if (!current || !localStreamRef.current) return;
    const muted = !current.muted;
    localStreamRef.current.getAudioTracks().forEach((track) => { track.enabled = !muted; });
    updateCallSnapshot({ muted });
  }, [updateCallSnapshot]);

  const flushPendingIceCandidates = useCallback(async (peerConnection) => {
    const pending = pendingIceCandidatesRef.current.splice(0);
    for (const candidate of pending) await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
  }, []);

  const negotiateAudioCall = useCallback(async ({ call_id: callId } = {}) => {
    if (!audioCallRef.current || audioCallRef.current.callId !== callId) return;
    try {
      const peerConnection = createPeerConnection(callId);
      updateCallSnapshot({ status: "connecting" });
      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);
      socketRef.current?.emit("call:signal", {
        call_id: callId,
        signal: { type: "description", description: peerConnection.localDescription.toJSON() },
      });
    } catch (error) {
      setAudioCallError(error.message || "Could not create the audio connection.");
    }
  }, [createPeerConnection, updateCallSnapshot]);

  const handleAudioCallSignal = useCallback(async ({ call_id: callId, signal } = {}) => {
    if (!audioCallRef.current || audioCallRef.current.callId !== callId || !signal) return;
    try {
      const peerConnection = createPeerConnection(callId);
      if (signal.type === "candidate") {
        if (peerConnection.remoteDescription) await peerConnection.addIceCandidate(new RTCIceCandidate(signal.candidate));
        else pendingIceCandidatesRef.current.push(signal.candidate);
        return;
      }
      if (signal.type !== "description") return;
      const description = new RTCSessionDescription(signal.description);
      await peerConnection.setRemoteDescription(description);
      await flushPendingIceCandidates(peerConnection);
      if (description.type === "offer") {
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);
        socketRef.current?.emit("call:signal", {
          call_id: callId,
          signal: { type: "description", description: peerConnection.localDescription.toJSON() },
        });
      }
    } catch (error) {
      setAudioCallError(error.message || "The audio connection could not be established.");
    }
  }, [createPeerConnection, flushPendingIceCandidates]);

  const refreshCartCount = useCallback(async () => {
    if (!isAuthenticated || user?.role !== "buyer") {
      setCartCount(0);
      setCartRemovalAlert(null);
      return;
    }

    try {
      const response = await axiosClient.get("/orders/cart");
      if (!response.data.success) return;
      setCartCount(Number(response.data.count) || 0);
      if (response.data.removedItems?.length) {
        setCartRemovalAlert({
          items: response.data.removedItems,
          key: Date.now(),
        });
      }
    } catch (error) {
      console.error("Cart badge refresh error:", error);
    }
  }, [isAuthenticated, user?.role]);

  useEffect(() => {
    refreshCartCount();
  }, [refreshCartCount]);

  useEffect(() => {
    const handleCartChanged = () => refreshCartCount();
    window.addEventListener("agrilink:cart-updated", handleCartChanged);
    return () => window.removeEventListener("agrilink:cart-updated", handleCartChanged);
  }, [refreshCartCount]);

  const dismissCartRemovalAlert = useCallback(() => setCartRemovalAlert(null), []);

  useEffect(() => {
    if (!isAuthenticated || !user) {
      setSocket(null);
      socketRef.current = null;
      setConnectionState("offline");
      setMessageToasts([]);
      setPresenceByUser({});
      clearAudioCall();
      return undefined;
    }
    const instance = io(socketUrl, { auth: { token: localStorage.getItem("agrilink_token") }, transports: ["websocket", "polling"], reconnection: true, reconnectionAttempts: Infinity });
    socketRef.current = instance;
    instance.on("connect", () => {
      setConnectionState("live");
      instance.emit("user:join");
      if (typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    });
    instance.on("disconnect", () => {
      setConnectionState("offline");
      if (audioCallRef.current) clearAudioCall();
    });
    instance.on("connect_error", () => setConnectionState("delayed"));
    instance.on("presence:update", (presence) => {
      const userId = Number(presence?.userId);
      if (!Number.isSafeInteger(userId) || userId < 1) return;
      setPresenceByUser((current) => ({
        ...current,
        [userId]: { status: presence.status, last_seen_at: presence.last_seen_at || null },
      }));
    });
    instance.on("call:incoming", (incoming) => {
      if (!incoming?.call_id || !Number(incoming.caller_id)) return;
      if (audioCallRef.current) {
        instance.emit("call:reject", { call_id: incoming.call_id });
        return;
      }
      setAudioCallError("");
      setCallSnapshot({
        callId: incoming.call_id,
        peerId: Number(incoming.caller_id),
        peerName: incoming.caller_name || "Marketplace user",
        direction: "incoming",
        status: "incoming",
        muted: false,
        localStream: null,
        remoteStream: null,
        startedAt: null,
      });
    });
    instance.on("call:accepted", (accepted) => { void negotiateAudioCall(accepted); });
    instance.on("call:signal", (signal) => { void handleAudioCallSignal(signal); });
    instance.on("call:ended", (ended) => {
      if (audioCallRef.current?.callId === ended?.call_id) clearAudioCall();
    });
    instance.on("notification:new", (notification) => {
      setUnreadCount((count) => count + 1);
      setLastNotification(notification);
      if (notification.notification_type === "chat" && Number(notification.sender_id) > 0) {
        const toast = {
          id: notification.message_id || `${notification.sender_id}-${Date.now()}`,
          senderId: Number(notification.sender_id),
          senderName: notification.sender_name || notification.title?.replace(/^New message from\s*/i, "") || "New message",
          preview: notification.message || "Sent you a message.",
        };
        setMessageToasts((current) => current.some((item) => String(item.id) === String(toast.id))
          ? current
          : [...current.slice(-2), toast]);
      }
      if (typeof Notification !== "undefined" && Notification.permission === "granted" &&
          (notification.notification_type !== "chat" || document.hidden)) {
        new Notification(notification.title || "AgriLink update", {
          body: notification.message,
          tag: notification.notification_type === "chat" ? `agrilink-chat-${notification.sender_id}` : undefined,
        });
      }
    });
    setSocket(instance);
    return () => {
      if (socketRef.current === instance) socketRef.current = null;
      instance.disconnect();
      clearAudioCall();
    };
  }, [isAuthenticated, user, setCallSnapshot, clearAudioCall, negotiateAudioCall, handleAudioCallSignal]);

  const dismissMessageToast = useCallback((id) => {
    setMessageToasts((current) => current.filter((item) => String(item.id) !== String(id)));
  }, []);

  const value = useMemo(() => ({
    socket,
    connectionState,
    unreadCount,
    setUnreadCount,
    lastNotification,
    messageToasts,
    dismissMessageToast,
    presenceByUser,
    audioCall,
    audioCallError,
    startAudioCall,
    acceptAudioCall,
    rejectAudioCall,
    endAudioCall,
    toggleAudioMute,
    cartCount,
    setCartCount,
    refreshCartCount,
    cartRemovalAlert,
    dismissCartRemovalAlert,
    setCartRemovalAlert,
  }), [socket, connectionState, unreadCount, lastNotification, messageToasts, dismissMessageToast,
    presenceByUser, audioCall, audioCallError, startAudioCall, acceptAudioCall, rejectAudioCall,
    endAudioCall, toggleAudioMute, cartCount, refreshCartCount, cartRemovalAlert, dismissCartRemovalAlert]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export const useRealtime = () => useContext(RealtimeContext);
