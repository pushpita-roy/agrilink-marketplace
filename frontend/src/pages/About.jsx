import { Link } from "react-router-dom";
import {
  Sprout,
  ShoppingBag,
  MapPin,
  Mail,
  Phone,
  CheckCircle2,
} from "lucide-react";

export default function About() {
  const steps = [
    {
      num: "01",
      title: "Rooftop Cultivation & Listing",
      desc: "Urban gardeners in Dhaka harvest morning-fresh organic vegetables and herbs from their balconies and rooftops, posting real photos and stock on AgriLink.",
    },
    {
      num: "02",
      title: "Hyper-Local 3km Discovery",
      desc: "Nearby buyers view freshly listed produce grown within a 3-kilometer radius to guarantee maximum freshness, zero cold-storage delays, and zero transit emissions.",
    },
    {
      num: "03",
      title: "Direct Order Confirmation",
      desc: "Buyers select their quantity and specify their preferred pickup window (morning or evening) with convenient cash-on-pickup payment.",
    },
    {
      num: "04",
      title: "Neighbor Pickup",
      desc: "Once the grower confirms readiness, the buyer walks or bikes over to the designated neighborhood pickup spot to collect their chemical-free produce.",
    },
  ];

  const gardenerBenefits = [
    "Monetize surplus home harvests with zero middlemen fees.",
    "Eliminate organic produce wastage from small family gardens.",
    "Connect with appreciative neighborhood food lovers.",
    "Receive local microclimate tips tailored to Dhaka rooftops.",
  ];

  const buyerBenefits = [
    "Peak nutritional density harvested hours before pickup.",
    "Guaranteed 100% chemical-free and synthetic pesticide-free produce.",
    "Zero food miles, cutting urban carbon transit emissions.",
    "Foster strong, resilient neighborhood community ties.",
  ];

  return (
    <div style={{ maxWidth: "1050px", margin: "2.5rem auto", padding: "0 1.5rem" }}>
      {/* Hero Header */}
      <div style={{ textAlign: "center", marginBottom: "3.5rem" }}>
        <span
          style={{
            fontSize: "0.85rem",
            fontWeight: 700,
            textTransform: "uppercase",
            color: "#1e7040",
            background: "#eaf6ee",
            padding: "5px 14px",
            borderRadius: "20px",
          }}
        >
          Our Mission & Vision
        </span>
        <h1
          style={{
            fontSize: "2.6rem",
            fontWeight: 800,
            color: "#1f2937",
            marginTop: "1rem",
            letterSpacing: "-0.5px",
          }}
        >
          Transforming Dhaka Rooftops into Food Forests
        </h1>
        <p
          style={{
            color: "#6b7280",
            fontSize: "1.1rem",
            maxWidth: "700px",
            margin: "1rem auto 0",
            lineHeight: 1.6,
          }}
        >
          AgriLink is an innovative hyper-local platform designed to connect urban rooftop and veranda gardeners with nearby consumers for chemical-free micro-harvests with zero food miles.
        </p>
      </div>

      {/* Purpose of AgriLink */}
      <div
        style={{
          background: "#fff",
          borderRadius: "16px",
          border: "1px solid #e5e7eb",
          padding: "2.5rem",
          marginBottom: "3.5rem",
          boxShadow: "0 4px 15px rgba(0,0,0,0.02)",
        }}
      >
        <h2 style={{ fontSize: "1.5rem", fontWeight: 800, color: "#1f2937", marginBottom: "1rem" }}>
          🌿 The Purpose Behind AgriLink
        </h2>
        <p style={{ color: "#4b5563", fontSize: "1rem", lineHeight: 1.7, marginBottom: "1.25rem" }}>
          In dense megacities like Dhaka, vegetables often travel hundreds of kilometers from distant rural districts over 24-48 hours, treated with chemicals and preservatives to withstand transit. Simultaneously, thousands of urban residents cultivate thriving rooftop and veranda gardens, often having surplus tomatoes, chilies, mint, and bottle gourds that go unharvested.
        </p>
        <p style={{ color: "#4b5563", fontSize: "1rem", lineHeight: 1.7 }}>
          AgriLink solves both problems by establishing a verified hyper-local marketplace. We bridge urban gardeners with neighbors within a 3-kilometer radius to trade wholesome, morning-fresh crops directly with peer-to-peer trust.
        </p>
      </div>

      {/* How AgriLink Works */}
      <div style={{ marginBottom: "3.5rem" }}>
        <div style={{ textAlign: "center", marginBottom: "2.5rem" }}>
          <h2 style={{ fontSize: "1.8rem", fontWeight: 800, color: "#1f2937" }}>
            How AgriLink Works
          </h2>
          <p style={{ color: "#6b7280", fontSize: "0.95rem" }}>
            A transparent 4-step hyper-local harvest cycle
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
            gap: "1.5rem",
          }}
        >
          {steps.map((s, idx) => (
            <div
              key={idx}
              style={{
                background: "#fff",
                borderRadius: "14px",
                border: "1px solid #e5e7eb",
                padding: "1.75rem",
                position: "relative",
              }}
            >
              <div
                style={{
                  fontSize: "1.8rem",
                  fontWeight: 900,
                  color: "#1e7040",
                  opacity: 0.35,
                  marginBottom: "0.5rem",
                }}
              >
                {s.num}
              </div>
              <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#1f2937", marginBottom: "0.5rem" }}>
                {s.title}
              </h3>
              <p style={{ fontSize: "0.85rem", color: "#6b7280", lineHeight: 1.6 }}>
                {s.desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Benefits for Urban Gardeners and Buyers */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "2rem",
          marginBottom: "3.5rem",
        }}
      >
        {/* For Gardeners */}
        <div
          style={{
            background: "#f0fdf4",
            borderRadius: "16px",
            border: "1px solid #bbf7d0",
            padding: "2rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "1rem" }}>
            <div style={{ background: "#1e7040", color: "#fff", padding: "8px", borderRadius: "10px" }}>
              <Sprout size={22} />
            </div>
            <h3 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#166534" }}>
              Benefits for Urban Gardeners
            </h3>
          </div>
          <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {gardenerBenefits.map((b, i) => (
              <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: "8px", fontSize: "0.9rem", color: "#166534" }}>
                <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: "2px" }} />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* For Buyers */}
        <div
          style={{
            background: "#eff6ff",
            borderRadius: "16px",
            border: "1px solid #bfdbfe",
            padding: "2rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "1rem" }}>
            <div style={{ background: "#1d4ed8", color: "#fff", padding: "8px", borderRadius: "10px" }}>
              <ShoppingBag size={22} />
            </div>
            <h3 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#1e40af" }}>
              Benefits for City Buyers
            </h3>
          </div>
          <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {buyerBenefits.map((b, i) => (
              <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: "8px", fontSize: "0.9rem", color: "#1e40af" }}>
                <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: "2px" }} />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Contact & Support Information */}
      <div
        style={{
          background: "#fff",
          borderRadius: "16px",
          border: "1px solid #e5e7eb",
          padding: "2.5rem",
          display: "grid",
          gridTemplateColumns: "1.5fr 1fr",
          gap: "2.5rem",
          alignItems: "center",
          marginBottom: "3rem",
        }}
      >
        <div>
          <h2 style={{ fontSize: "1.4rem", fontWeight: 800, color: "#1f2937", marginBottom: "0.5rem" }}>
            Contact & Support Hub
          </h2>
          <p style={{ color: "#6b7280", fontSize: "0.95rem", lineHeight: 1.6, marginBottom: "1.5rem" }}>
            Have questions about listing rooftop produce, neighborhood boundaries, or platform security? Our team is available 7 days a week.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", fontSize: "0.9rem", color: "#374151" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <Mail size={18} color="#1e7040" /> <strong>Email:</strong> support@agrilink.local
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <Phone size={18} color="#1e7040" /> <strong>Helpline:</strong> +880 1700-000000 (9 AM - 6 PM)
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <MapPin size={18} color="#1e7040" /> <strong>Urban Hub:</strong> Mirpur-2 & Dhanmondi, Dhaka, Bangladesh
            </div>
          </div>
        </div>

        <div style={{ textAlign: "center", background: "#f9fafb", padding: "2rem", borderRadius: "12px", border: "1px solid #e5e7eb" }}>
          <h3 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "0.5rem" }}>
            Virtual Assistant
          </h3>
          <p style={{ fontSize: "0.85rem", color: "#6b7280", marginBottom: "1rem" }}>
            Get instant automated answers about ordering, registration, and pickup.
          </p>
          <Link
            to="/chatbot"
            style={{
              background: "#1e7040",
              color: "#fff",
              padding: "0.65rem 1.4rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.9rem",
              textDecoration: "none",
              display: "inline-block",
            }}
          >
            Launch Chatbot →
          </Link>
        </div>
      </div>
    </div>
  );
}
