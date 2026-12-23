/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState } from "react";
import { Clock3, Gavel, Send } from "lucide-react";
import axiosClient from "../../api/axiosClient";
import { useRealtime } from "../../context/RealtimeContext";

const money = (value) => `BDT ${Number(value || 0).toLocaleString("en-BD", { maximumFractionDigits: 2 })}`;
const secondsLeft = (end) => Math.max(0, Math.floor((new Date(end).getTime() - Date.now()) / 1000));

export default function GardenerAuctions() {
  const [auctions, setAuctions] = useState([]);
  const [details, setDetails] = useState({});
  const [prices, setPrices] = useState({});
  const [error, setError] = useState("");
  const { socket } = useRealtime() || {};

  const load = useCallback(async () => {
    try {
      const response = await axiosClient.get("/reverse-auctions/gardener");
      setAuctions(response.data.data || []);
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not load buyer requests.");
    }
  }, []);

  useEffect(() => {
    load();
    const interval = window.setInterval(load, 10000);
    return () => window.clearInterval(interval);
  }, [load]);

  useEffect(() => {
    if (!socket) return undefined;
    const refreshAuction = (payload) => {
      if (!payload?.auction_id) return;
      if (payload.status === "cancelled") {
        const auctionId = Number(payload.auction_id);
        setDetails((current) => current[auctionId]
          ? { ...current, [auctionId]: { ...current[auctionId], status: "cancelled" } }
          : current);
      }
      load();
    };
    socket.on("reverse-auction:updated", refreshAuction);
    return () => socket.off("reverse-auction:updated", refreshAuction);
  }, [load, socket]);

  const toggleDetails = async (auctionId) => {
    if (details[auctionId]) {
      setDetails((current) => {
        const next = { ...current };
        delete next[auctionId];
        return next;
      });
      return;
    }
    try {
      const response = await axiosClient.get(`/reverse-auctions/${auctionId}`);
      setDetails((current) => ({ ...current, [auctionId]: response.data.data }));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not open this request.");
    }
  };

  const bid = async (auctionId, seller) => {
    const value = Number(prices[`${auctionId}-${seller.product_id}`]);
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter a valid bid amount greater than zero.");
      return;
    }
    try {
      setError("");
      await axiosClient.post(`/reverse-auctions/${auctionId}/bids`, {
        product_id: seller.product_id,
        bid_price: value,
      });
      setPrices((current) => ({ ...current, [`${auctionId}-${seller.product_id}`]: "" }));
      const response = await axiosClient.get(`/reverse-auctions/${auctionId}`);
      setDetails((current) => ({ ...current, [auctionId]: response.data.data }));
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not place this bid.");
    }
  };

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: "2rem 1.25rem 4rem" }}>
      <div style={{ background: "linear-gradient(135deg, #0f4c3a, #256d4c)", color: "#fff", borderRadius: 22, padding: "1.6rem", marginBottom: "1.25rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Gavel size={24} />
          <div>
            <h1 style={{ margin: 0, fontSize: "1.55rem" }}>Live buyer requests</h1>
            <p style={{ margin: "5px 0 0", opacity: .85 }}>Compete fairly by offering your best available harvest price.</p>
          </div>
        </div>
      </div>

      {error && <p role="alert" style={{ background: "#fef2f2", color: "#991b1b", padding: 12, borderRadius: 9 }}>{error}</p>}
      {!auctions.length ? (
        <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 16, padding: "3rem", textAlign: "center", color: "#6b7280" }}>
          No live buyer requests for your listings right now.
        </div>
      ) : (
        <div style={{ display: "grid", gap: 14 }}>
          {auctions.map((auction) => {
            const auctionId = Number(auction.auction_id);
            const detail = details[auctionId];
            const remainingSeconds = secondsLeft(auction.ends_at);
            const isActive = auction.status === "active" && remainingSeconds > 0;
            const cancelled = auction.status === "cancelled";
            const statusLabel = cancelled
              ? "Cancelled by buyer"
              : isActive
                ? `${Math.ceil(remainingSeconds / 60)}m left`
                : auction.status === "active" ? "Bidding ended" : auction.status;

            return (
              <article key={auctionId} style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 16, padding: "1.2rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div>
                    <span style={{ color: "#6b7280", fontSize: ".78rem", fontWeight: 700 }}>BUYER REQUEST #{auctionId}</span>
                    <h2 style={{ margin: "4px 0", fontSize: "1.08rem" }}>{auction.requested_product_name || "Produce request"}</h2>
                    <span style={{ color: "#64748b", fontSize: ".82rem" }}>
                      {auction.requested_quantity} {auction.requested_unit || "units"} requested · Target price: <strong>{money(auction.target_price)}</strong>
                    </span>
                  </div>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: cancelled ? "#991b1b" : isActive ? "#b45309" : "#475569", background: cancelled ? "#fef2f2" : isActive ? "#fff7ed" : "#f1f5f9", padding: "7px 10px", borderRadius: 20, fontWeight: 800, alignSelf: "flex-start" }}>
                    <Clock3 size={15} />{statusLabel}
                  </span>
                </div>

                {cancelled ? (
                  <div role="status" style={{ marginTop: 14, background: "#fff7f7", border: "1px solid #fecaca", borderRadius: 10, padding: "10px 12px", color: "#991b1b", fontSize: ".86rem" }}>
                    The buyer cancelled this request. Bidding is closed for this listing.
                  </div>
                ) : isActive ? (
                  <>
                    <button onClick={() => toggleDetails(auctionId)} style={{ marginTop: 14, border: "1px solid #bbf7d0", background: "#f0fdf4", color: "#166534", borderRadius: 8, padding: "9px 12px", fontWeight: 800, cursor: "pointer" }}>
                      {detail ? "Hide bidding panel" : "View & submit your best price"}
                    </button>
                    {detail && detail.status === "active" && (
                      <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
                        {detail.sellers.filter((seller) => seller.is_mine).map((seller) => (
                          <div key={seller.product_id} style={{ borderTop: "1px solid #edf2ee", paddingTop: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                            <div>
                              <strong>{seller.product_name}</strong>
                              <div style={{ color: "#718078", fontSize: ".78rem" }}>
                                No minimum or maximum · Your best bid: {seller.best_bid ? money(seller.best_bid) : "No bid yet"}
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 7, alignItems: "center" }}>
                              <input
                                type="number"
                                step="0.01"
                                placeholder="Your best price"
                                value={prices[`${auctionId}-${seller.product_id}`] || ""}
                                onChange={(event) => setPrices((current) => ({ ...current, [`${auctionId}-${seller.product_id}`]: event.target.value }))}
                                style={{ width: 135, border: "1px solid #d1d5db", borderRadius: 7, padding: 8 }}
                              />
                              <button onClick={() => bid(auctionId, seller)} style={{ border: 0, borderRadius: 7, padding: "8px 11px", background: "#166534", color: "#fff", fontWeight: 800, display: "flex", gap: 5, alignItems: "center" }}>
                                <Send size={14} />Bid
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
