import { useEffect, useState } from "react";
import { Download } from "lucide-react";

export default function InstallAppButton({ mobile = false }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
  });

  useEffect(() => {
    const handleBeforeInstall = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  if (isInstalled || !deferredPrompt) return null;

  const handleInstall = async () => {
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => null);
    if (choice?.outcome === "accepted") setIsInstalled(true);
    setDeferredPrompt(null);
  };

  if (mobile) {
    return (
      <button
        type="button"
        onClick={handleInstall}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "12px",
          padding: "12px",
          borderRadius: "10px",
          border: "1px solid #bbf7d0",
          background: "#f0fdf4",
          color: "#166534",
          fontSize: "0.95rem",
          fontWeight: 700,
          cursor: "pointer",
          width: "100%",
          textAlign: "left",
        }}
      >
        <Download size={17} /> Install AgriLink App
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleInstall}
      title="Install AgriLink as an app"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "5px",
        padding: "6px 10px",
        borderRadius: "8px",
        border: "1px solid #bbf7d0",
        background: "#f0fdf4",
        color: "#166534",
        fontSize: "0.82rem",
        fontWeight: 700,
        cursor: "pointer",
        whiteSpace: "nowrap",
        flexShrink: 0,
      }}
    >
      <Download size={14} /> Install App
    </button>
  );
}
