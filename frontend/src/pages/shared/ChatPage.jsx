import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AuthContext } from "../../context/AuthContext";
import { useRealtime } from "../../context/RealtimeContext";
import axiosClient from "../../api/axiosClient";
import { MessageSquare, Search, Send, Plus, ArrowLeft, ImagePlus, Phone, Pencil, Trash2, X, Check } from "lucide-react";

const panelStyle = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12 };
const messageActionStyle = { display: "inline-grid", placeItems: "center", border: "1px solid #cbd5e1", borderRadius: 7, padding: 6, background: "#fff", color: "#475569", cursor: "pointer" };
const subtleActionStyle = { display: "inline-flex", alignItems: "center", gap: 4, border: 0, borderRadius: 5, padding: "3px 5px", background: "transparent", color: "#64748b", cursor: "pointer", fontSize: ".68rem" };

function presenceLabel(person, livePresence) {
  const online = livePresence?.status ? livePresence.status === "online" : person.is_online;
  if (online) return "Online now";
  const lastSeen = livePresence?.last_seen_at || person.last_seen_at;
  if (!lastSeen) return "Offline";
  const date = new Date(lastSeen);
  if (Number.isNaN(date.getTime())) return "Offline";
  const sameDay = date.toDateString() === new Date().toDateString();
  return `Last seen ${sameDay ? `today at ${date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`;
}

function PrivateMessageImage({ messageId }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl;
    axiosClient.get(`/chat/media/${messageId}`, { responseType: "blob" })
      .then((response) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(response.data);
        setUrl(objectUrl);
      })
      .catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [messageId]);
  if (failed) return <span style={{ display: "block", color: "#64748b", fontSize: ".8rem", marginTop: 5 }}>Photo is unavailable.</span>;
  if (!url) return <span style={{ display: "block", color: "#64748b", fontSize: ".8rem", marginTop: 5 }}>Loading photo…</span>;
  return <img src={url} alt="Image shared in this conversation" style={{ display: "block", maxWidth: "min(260px, 65vw)", maxHeight: 280, objectFit: "contain", borderRadius: 9, marginTop: 5 }} />;
}

export default function ChatPage() {
  const { user } = useContext(AuthContext);
  const realtime = useRealtime() || {};
  const { socket, presenceByUser = {}, startAudioCall } = realtime;
  const [searchParams, setSearchParams] = useSearchParams();
  const [conversations, setConversations] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [active, setActive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [contactSearch, setContactSearch] = useState("");
  const [showContacts, setShowContacts] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editText, setEditText] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const imageInputRef = useRef(null);
  const userId = user?.userId || user?.user_id || user?.id;
  const activeContact = useMemo(
    () => contacts.find((contact) => Number(contact.user_id) === Number(active)) ||
      conversations.find((contact) => Number(contact.user_id) === Number(active)),
    [active, contacts, conversations]
  );
  const activePresence = active ? presenceByUser[Number(active)] : null;

  const loadConversations = useCallback(async () => {
    const response = await axiosClient.get("/chat/conversations");
    if (response.data.success) setConversations(response.data.conversations || []);
  }, []);

  const loadMessages = useCallback(async (id) => {
    const response = await axiosClient.get(`/chat/messages/${id}`);
    if (response.data.success) setMessages(response.data.messages || []);
  }, []);

  const selectConversation = useCallback(async (id) => {
    setActive(Number(id));
    setMessages([]);
    setError("");
    setShowContacts(false);
    setSearchParams({ userId: String(id) });
    try {
      await loadMessages(id);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not load this conversation.");
    }
  }, [loadMessages, setSearchParams]);

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      setLoading(true);
      try {
        const [conversationResponse, contactResponse] = await Promise.all([
          axiosClient.get("/chat/conversations"),
          axiosClient.get("/chat/contacts"),
        ]);
        if (cancelled) return;
        const existing = conversationResponse.data.conversations || [];
        const available = contactResponse.data.contacts || [];
        setConversations(existing);
        setContacts(available);

        const requestedId = Number(searchParams.get("userId"));
        if (requestedId && available.some((contact) => Number(contact.user_id) === requestedId)) {
          setActive(requestedId);
          const messageResponse = await axiosClient.get(`/chat/messages/${requestedId}`);
          if (!cancelled && messageResponse.data.success) setMessages(messageResponse.data.messages || []);
        } else if (requestedId && existing.some((conversation) => Number(conversation.user_id) === requestedId)) {
          setActive(requestedId);
          const messageResponse = await axiosClient.get(`/chat/messages/${requestedId}`);
          if (!cancelled && messageResponse.data.success) setMessages(messageResponse.data.messages || []);
        }
      } catch (requestError) {
        if (!cancelled) setError(requestError.response?.data?.message || "Could not load messages. Please retry.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    initialize();
    return () => { cancelled = true; };
  }, [searchParams]);

  useEffect(() => {
    if (!socket) return undefined;
    const appendMessage = (message) => {
      setMessages((items) => items.some((item) => Number(item.message_id) === Number(message.message_id))
        ? items
        : [...items, message]);
    };
    const receive = (message) => {
      if (Number(message.sender_id) === Number(active)) appendMessage(message);
      loadConversations().catch(() => {});
    };
    const sent = (message) => {
      if (Number(message.receiver_id) === Number(active)) appendMessage(message);
      loadConversations().catch(() => {});
    };
    const edited = (message) => {
      setMessages((items) => items.map((item) => Number(item.message_id) === Number(message.message_id)
        ? { ...item, ...message }
        : item));
      loadConversations().catch(() => {});
    };
    const deleted = (event) => {
      setMessages((items) => items.map((item) => Number(item.message_id) === Number(event.message_id)
        ? { ...item, message_text: "", attachment_url: null, attachment_type: null, deleted_at: event.deleted_at }
        : item));
      loadConversations().catch(() => {});
    };
    const read = (event) => {
      if (Number(event.readBy) !== Number(active)) return;
      setMessages((items) => items.map((item) => Number(item.sender_id) === Number(userId)
        ? { ...item, is_read: 1 }
        : item));
    };
    socket.on("chat:received", receive);
    socket.on("chat:sent", sent);
    socket.on("chat:edited", edited);
    socket.on("chat:deleted", deleted);
    socket.on("chat:messages_read", read);
    return () => {
      socket.off("chat:received", receive);
      socket.off("chat:sent", sent);
      socket.off("chat:edited", edited);
      socket.off("chat:deleted", deleted);
      socket.off("chat:messages_read", read);
    };
  }, [socket, active, loadConversations, userId]);

  const send = async (event) => {
    event.preventDefault();
    const messageText = text.trim();
    if (!active || (!messageText && !selectedImage) || sending) return;
    setSending(true);
    setError("");
    try {
      let attachmentPath = null;
      if (selectedImage) {
        const formData = new FormData();
        formData.append("image", selectedImage);
        const uploadResponse = await axiosClient.post("/chat/upload-image", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        attachmentPath = uploadResponse.data.data.attachment_path;
      }
      const response = await axiosClient.post("/chat/send", {
        receiver_id: active,
        message_text: messageText,
        attachment_path: attachmentPath,
      });
      if (response.data.success) {
        const sentMessage = response.data.message;
        setMessages((items) => items.some((item) => Number(item.message_id) === Number(sentMessage.message_id))
          ? items
          : [...items, sentMessage]);
        setText("");
        setSelectedImage(null);
        setImagePreview("");
        await loadConversations();
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Message could not be sent. Try again.");
    } finally {
      setSending(false);
    }
  };

  const beginEdit = (message) => {
    setEditingMessageId(Number(message.message_id));
    setEditText(message.message_text || "");
    setError("");
  };

  const saveEdit = async (event) => {
    event.preventDefault();
    if (!editingMessageId || !editText.trim() || editSaving) return;
    setEditSaving(true);
    setError("");
    try {
      const response = await axiosClient.patch(`/chat/messages/${editingMessageId}`, { message_text: editText });
      if (response.data.success) {
        setMessages((items) => items.map((item) => Number(item.message_id) === editingMessageId
          ? { ...item, ...response.data.data }
          : item));
        setEditingMessageId(null);
        setEditText("");
        await loadConversations();
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not edit this message.");
    } finally {
      setEditSaving(false);
    }
  };

  const deleteMessage = async (message) => {
    setError("");
    try {
      const response = await axiosClient.delete(`/chat/messages/${message.message_id}`);
      if (response.data.success) {
        setMessages((items) => items.map((item) => Number(item.message_id) === Number(message.message_id)
          ? { ...item, message_text: "", attachment_url: null, attachment_type: null, deleted_at: response.data.data.deleted_at }
          : item));
        await loadConversations();
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not delete this message.");
    }
  };

  const callActiveContact = async () => {
    if (!activeContact || !startAudioCall) return;
    setError("");
    try {
      await startAudioCall(activeContact);
    } catch (requestError) {
      setError(requestError.message || "Could not start the audio call.");
    }
  };

  const selectImage = (file) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setError("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Message images must be 5 MB or smaller.");
      return;
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(URL.createObjectURL(file));
    setSelectedImage(file);
    setError("");
  };

  useEffect(() => () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  const filteredContacts = contacts.filter((contact) =>
    `${contact.full_name} ${contact.username || ""} ${contact.general_area || ""}`
      .toLowerCase().includes(contactSearch.trim().toLowerCase())
  );

  const renderMessage = (message) => {
    const isOwn = Number(message.sender_id) === Number(userId);
    const isDeleted = Boolean(message.deleted_at);
    const isEditing = Number(editingMessageId) === Number(message.message_id);
    return (
      <div key={message.message_id} style={{ textAlign: isOwn ? "right" : "left", margin: "10px 0" }}>
        <div style={{ display: "inline-block", maxWidth: "min(82%, 560px)", textAlign: "left", padding: "9px 12px", borderRadius: 12, background: isOwn ? "#dcfce7" : "#fff", border: "1px solid #e5e7eb", overflowWrap: "anywhere" }}>
          {isEditing ? (
            <form onSubmit={saveEdit} style={{ display: "flex", gap: 6 }}>
              <input aria-label="Edit message" value={editText} maxLength={2000} onChange={(event) => setEditText(event.target.value)} autoFocus style={{ minWidth: 0, flex: 1, padding: 7, border: "1px solid #cbd5e1", borderRadius: 7 }} />
              <button type="submit" disabled={editSaving || !editText.trim()} aria-label="Save message edit" style={messageActionStyle}><Check size={15} /></button>
              <button type="button" onClick={() => setEditingMessageId(null)} aria-label="Cancel message edit" style={messageActionStyle}><X size={15} /></button>
            </form>
          ) : isDeleted ? (
            <em style={{ color: "#64748b", fontSize: ".86rem" }}>This message was deleted.</em>
          ) : (
            <>
              {message.attachment_url && <PrivateMessageImage key={`${message.message_id}-${message.attachment_url}`} messageId={message.message_id} />}
              {message.message_text && <span>{message.message_text}</span>}
              {isOwn && <small style={{ marginLeft: 6, color: "#64748b", whiteSpace: "nowrap" }}>{message.is_read ? "✓✓" : "✓"}</small>}
              {message.edited_at && <small style={{ display: "block", color: "#64748b", fontSize: ".68rem", marginTop: 3 }}>Edited</small>}
            </>
          )}
        </div>
        {isOwn && !isDeleted && !isEditing && <div style={{ display: "flex", justifyContent: "flex-end", gap: 4, marginTop: 2 }}>
          {!message.attachment_url && <button type="button" onClick={() => beginEdit(message)} style={subtleActionStyle}><Pencil size={12} /> Edit</button>}
          <button type="button" onClick={() => deleteMessage(message)} style={{ ...subtleActionStyle, color: "#b91c1c" }}><Trash2 size={12} /> Delete</button>
        </div>}
      </div>
    );
  };

  return (
    <main style={{ maxWidth: 1100, margin: "2rem auto", padding: "0 1rem", color: "#1f2937" }}>
      <h1 style={{ margin: "0 0 1rem", fontSize: "1.8rem" }}>Messages</h1>
      <div style={{ ...panelStyle, display: "grid", gridTemplateColumns: "minmax(240px, 0.36fr) 1fr", minHeight: 540, overflow: "hidden" }}>
        <aside style={{ borderRight: "1px solid #e5e7eb", padding: 14, minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <h2 style={{ fontSize: "1rem", margin: 0 }}>Conversations</h2>
            <button type="button" onClick={() => setShowContacts((value) => !value)} style={{ display: "inline-flex", alignItems: "center", gap: 5, border: 0, borderRadius: 7, padding: "7px 9px", background: "#1e7040", color: "white", cursor: "pointer", fontWeight: 700 }}>
              {showContacts ? <ArrowLeft size={15} /> : <Plus size={15} />}
              {showContacts ? "Back" : "New chat"}
            </button>
          </div>

          {showContacts ? (
            <div style={{ marginTop: 14 }}>
              <p style={{ color: "#64748b", fontSize: "0.82rem", margin: "0 0 10px" }}>Choose a {user?.role === "buyer" ? "gardener" : "buyer"} to start messaging.</p>
              <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
                <Search size={17} style={{ marginTop: 8, color: "#64748b", flexShrink: 0 }} />
                <input value={contactSearch} onChange={(event) => setContactSearch(event.target.value)} placeholder="Search people or areas" style={{ width: "100%", minWidth: 0, padding: 8, border: "1px solid #cbd5e1", borderRadius: 7 }} />
              </div>
              {loading ? <p>Loading people…</p> : filteredContacts.length ? filteredContacts.map((contact) => (
                <button key={contact.user_id} type="button" onClick={() => selectConversation(contact.user_id)} style={{ display: "block", width: "100%", padding: 10, textAlign: "left", border: 0, borderRadius: 8, background: "transparent", cursor: "pointer" }}>
                  <strong>{contact.full_name}</strong>
                  <div style={{ color: "#64748b", fontSize: "0.78rem", marginTop: 3 }}>{contact.role}{contact.general_area ? ` · ${contact.general_area}` : ""}</div>
                  <div style={{ color: presenceByUser[Number(contact.user_id)]?.status === "online" || (!presenceByUser[Number(contact.user_id)] && contact.is_online) ? "#15803d" : "#64748b", fontSize: ".72rem", marginTop: 3 }}>
                    {presenceLabel(contact, presenceByUser[Number(contact.user_id)])}
                  </div>
                </button>
              )) : <p style={{ color: "#64748b", fontSize: "0.85rem" }}>No eligible users found.</p>}
            </div>
          ) : loading ? <p style={{ color: "#64748b", fontSize: "0.85rem" }}>Loading conversations…</p> : conversations.length ? (
            <div style={{ marginTop: 12 }}>
              {conversations.map((conversation) => (
                <button key={conversation.user_id} type="button" onClick={() => selectConversation(conversation.user_id)} style={{ display: "block", width: "100%", padding: 10, textAlign: "left", border: 0, borderRadius: 8, background: Number(active) === Number(conversation.user_id) ? "#eaf6ee" : "transparent", cursor: "pointer" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <strong>{conversation.full_name}</strong>
                    {Number(conversation.unread_count) > 0 && <span style={{ display: "grid", placeItems: "center", minWidth: 19, height: 19, padding: "0 4px", borderRadius: 999, background: "#dc2626", color: "white", fontSize: ".68rem", fontWeight: 800 }}>{Number(conversation.unread_count) > 99 ? "99+" : conversation.unread_count}</span>}
                  </div>
                  <div style={{ color: presenceByUser[Number(conversation.user_id)]?.status === "online" ? "#15803d" : "#64748b", fontSize: ".72rem", marginTop: 3 }}>
                    {presenceLabel(conversation, presenceByUser[Number(conversation.user_id)])}
                  </div>
                  <div style={{ color: "#64748b", fontSize: "0.78rem", marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{conversation.last_message || "No messages yet"}</div>
                </button>
              ))}
            </div>
          ) : <div style={{ marginTop: 18, color: "#64748b", fontSize: "0.86rem" }}>No chats yet. Press <strong>New chat</strong> to choose someone.</div>}
        </aside>

        <section style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          {activeContact && <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 16px", borderBottom: "1px solid #e5e7eb" }}>
            <div><strong>{activeContact.full_name}</strong><div style={{ color: activePresence?.status === "online" || (!activePresence && activeContact.is_online) ? "#15803d" : "#64748b", fontSize: ".78rem", marginTop: 3 }}>{presenceLabel(activeContact, activePresence)}</div></div>
            <button type="button" onClick={callActiveContact} disabled={!socket?.connected} title={socket?.connected ? `Call ${activeContact.full_name}` : "Connecting to messaging…"} aria-label={`Start audio call with ${activeContact.full_name}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, border: 0, borderRadius: 8, padding: "8px 11px", background: socket?.connected ? "#e7f6ec" : "#f1f5f9", color: socket?.connected ? "#166534" : "#94a3b8", fontWeight: 750, cursor: socket?.connected ? "pointer" : "not-allowed", whiteSpace: "nowrap" }}><Phone size={16} /> Audio call</button>
          </header>}
          <div style={{ flex: 1, padding: 16, overflowY: "auto", background: "#f8fafc" }}>
            {error && <div role="alert" style={{ color: "#b91c1c", background: "#fef2f2", padding: 9, borderRadius: 7, marginBottom: 10 }}>{error}</div>}
            {active ? messages.length ? messages.map(renderMessage)
              : <p style={{ color: "#64748b" }}>Start the conversation with {activeContact?.full_name || "this user"}.</p>
              : <div style={{ display: "grid", placeItems: "center", height: "100%", minHeight: 250, color: "#64748b", textAlign: "center" }}><div><MessageSquare size={32} style={{ margin: "0 auto 8px", opacity: 0.55 }} /><div>Select an existing chat or press <strong>New chat</strong>.</div></div></div>}
          </div>
          {active && <form onSubmit={send} style={{ display: "grid", gap: 8, padding: 12, borderTop: "1px solid #e5e7eb", background: "white" }}>
            {selectedImage && <div style={{ display: "flex", alignItems: "center", gap: 9, background: "#f8fafc", borderRadius: 9, padding: 7 }}>
              {imagePreview && <img src={imagePreview} alt="Selected message attachment" style={{ width: 48, height: 48, borderRadius: 7, objectFit: "cover" }} />}
              <span style={{ flex: 1, minWidth: 0, color: "#475569", fontSize: ".8rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{selectedImage.name}</span>
              <button type="button" onClick={() => { setSelectedImage(null); setImagePreview(""); }} aria-label="Remove selected image" style={messageActionStyle}><X size={15} /></button>
            </div>}
            <div style={{ display: "flex", gap: 8 }}>
              <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { selectImage(event.target.files?.[0]); event.target.value = ""; }} />
              <button type="button" onClick={() => imageInputRef.current?.click()} title="Attach a photo" aria-label="Attach a photo" style={{ display: "inline-grid", placeItems: "center", width: 42, flex: "0 0 42px", border: "1px solid #cbd5e1", borderRadius: 8, background: "white", color: "#166534", cursor: "pointer" }}><ImagePlus size={19} /></button>
              <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Write a message…" aria-label="Message" style={{ flex: 1, minWidth: 0, padding: 10, border: "1px solid #cbd5e1", borderRadius: 8 }} />
              <button type="submit" disabled={sending || (!text.trim() && !selectedImage)} aria-label="Send message" style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "0 14px", border: 0, borderRadius: 8, background: sending || (!text.trim() && !selectedImage) ? "#94a3b8" : "#1e7040", color: "white", cursor: sending || (!text.trim() && !selectedImage) ? "not-allowed" : "pointer" }}><Send size={16} /> {sending ? "Sending…" : "Send"}</button>
            </div>
          </form>}
        </section>
      </div>
    </main>
  );
}
