import { useContext, useState, useEffect, useRef } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import axiosClient from "../api/axiosClient";
import { useRealtime } from "../context/RealtimeContext";
import {
  Sprout, LogOut, LayoutDashboard, Bell, Menu, X,
  ShoppingBag, Package, ClipboardList, Heart, MessageCircle,
  User, CloudSun, Star, TrendingUp, Users,
  ShoppingCart, AlertCircle, Settings, Activity, CreditCard,
  FileText, ChevronDown, ChevronLeft, ChevronRight, Calendar,
} from "lucide-react";
import InstallAppButton from "./InstallAppButton";

/* ─── Colour tokens ─── */
const C = {
  green:   "#28714d",
  greenDk: "#174b35",
  greenLt: "#e8f1e9",
  amber:   "#a56617",
  amberLt: "#fef3c7",
  gray50:  "#f9fafb",
  gray100: "#f3f4f6",
  gray300: "#d1d5db",
  gray500: "#6b7280",
  gray700: "#374151",
  gray900: "#111827",
  white:   "#ffffff",
  red:     "#dc2626",
};

/* ─── Per‑role nav config ─── */
const NAV = {
  buyer: [
    { to: "/buyer/dashboard",  label: "Dashboard",   icon: <LayoutDashboard size={15} /> },
    { to: "/explore",          label: "Explore",      icon: <ShoppingBag size={15} />    },
    { to: "/cart",             label: "Cart",         icon: <ShoppingCart size={15} />   },
    { to: "/buyer/orders",     label: "My Orders",    icon: <ClipboardList size={15} />  },
    { to: "/buyer/offers",     label: "My Offers",    icon: <Package size={15} />        },
    { to: "/buyer/auctions",   label: "Live Bids",    icon: <TrendingUp size={15} />      },
    { to: "/buyer/wishlist",   label: "Wishlist",     icon: <Heart size={15} />          },
    { to: "/messages",         label: "Messages",     icon: <MessageCircle size={15} />  },
    { to: "/notifications",    label: "Notifications",icon: null /* badge icon */        },
    { to: "/buyer/profile",    label: "Profile",      icon: <User size={15} />           },
  ],
  gardener: [
    { to: "/gardener/dashboard",  label: "Dashboard",    icon: <LayoutDashboard size={15} /> },
    { to: "/gardener/products",   label: "Products",     icon: <Package size={15} />         },
    { to: "/gardener/inventory",  label: "Inventory",    icon: <ClipboardList size={15} />   },
    { to: "/gardener/orders",     label: "Orders",       icon: <ShoppingCart size={15} />    },
    { to: "/gardener/pickup-slots", label: "Pickup Slots", icon: <Calendar size={15} /> },
    { to: "/gardener/offers",     label: "Offers",       icon: <TrendingUp size={15} />      },
    { to: "/gardener/auctions",   label: "Live Requests", icon: <TrendingUp size={15} />      },
    { to: "/messages",            label: "Messages",     icon: <MessageCircle size={15} />   },
    { to: "/gardener/reviews",    label: "Reviews",      icon: <Star size={15} />            },
    { to: "/gardener/earnings",   label: "Earnings",     icon: <CreditCard size={15} />      },
    { to: "/weather",             label: "Weather Tips", icon: <CloudSun size={15} />        },
    { to: "/notifications",       label: "Notifications",icon: null                          },
    { to: "/gardener/profile",    label: "Profile",      icon: <User size={15} />            },
  ],
  admin: [
    { to: "/admin/dashboard",  label: "Dashboard",     icon: <LayoutDashboard size={15} /> },
    { to: "/admin/users",      label: "Users",         icon: <Users size={15} />           },
    { to: "/admin/products",   label: "Products",      icon: <Package size={15} />         },
    { to: "/admin/orders",     label: "Orders",        icon: <ShoppingCart size={15} />    },
    { to: "/admin/offers",     label: "Offers",        icon: <TrendingUp size={15} />      },
    { to: "/admin/reviews",    label: "Reviews",       icon: <Star size={15} />            },
    { to: "/admin/inventory",  label: "Inventory",     icon: <ClipboardList size={15} />   },
    { to: "/admin/payments",   label: "Payments",      icon: <CreditCard size={15} />      },
    { to: "/admin/reports",    label: "Reports",       icon: <FileText size={15} />        },
    { to: "/admin/logs",       label: "Activity Logs", icon: <Activity size={15} />        },
    { to: "/notifications",    label: "Notifications", icon: null                          },
    { to: "/admin/profile",    label: "Profile",       icon: <User size={15} />            },
    { to: "/admin/settings",   label: "Settings",      icon: <Settings size={15} />        },
  ],
};

/* ─── Helper: active link style ─── */
function navLink(isActive, role) {
  const activeColors = role === "admin"
    ? { color: "#92400e", background: "#fef3c7" }
    : { color: C.green, background: C.greenLt };
  return {
    display: "flex",
    alignItems: "center",
    gap: "5px",
    textDecoration: "none",
    padding: "6px 10px",
    borderRadius: "8px",
    fontSize: "0.83rem",
    fontWeight: 600,
    color: isActive ? activeColors.color : C.gray700,
    background: isActive ? activeColors.background : "transparent",
    transition: "background 0.15s, color 0.15s",
    whiteSpace: "nowrap",
  };
}

/* ─── Single nav item ─── */
function NavItem({ to, label, icon, unreadCount, cartCount, role }) {
  const location = useLocation();
  const isActive = location.pathname === to || (to !== "/" && location.pathname.startsWith(to));
  const isBell = label === "Notifications";
  const isCart = label === "Cart";
  const badgeCount = isBell ? unreadCount : isCart ? cartCount : 0;

  return (
    <Link to={to} style={navLink(isActive, role)} title={label} aria-label={isCart ? `Cart, ${cartCount} product${cartCount === 1 ? "" : "s"}` : label}>
      {isBell || isCart ? (
        <span style={{ position: "relative", display: "flex", alignItems: "center" }}>
          {isBell ? <Bell size={17} /> : icon}
          {badgeCount > 0 && (
            <span style={{
              position: "absolute", top: "-6px", right: "-6px",
              background: C.red, color: C.white, fontSize: "0.65rem",
              fontWeight: 800, borderRadius: "50%", minWidth: "16px",
              height: "16px", display: "flex", alignItems: "center",
              justifyContent: "center", padding: "0 2px",
            }}>
              {badgeCount > 99 ? "99+" : badgeCount}
            </span>
          )}
        </span>
      ) : icon}
      <span className="nav-label">{label}</span>
    </Link>
  );
}

/* ═══════════════════════════════════════════════════════
   MAIN NAVBAR
═══════════════════════════════════════════════════════ */
export default function Navbar() {
  const { user, isAuthenticated, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const realtime = useRealtime();

  const [unreadCount, setUnreadCount] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropRef = useRef(null);
  const navLinksRef = useRef(null);

  /* Fetch notification badge count */
  useEffect(() => {
    if (!isAuthenticated) return;
    axiosClient.get("/notifications")
      .then(res => {
        if (res.data.success) {
          const cnt = res.data.unreadCount || 0;
          setUnreadCount(cnt);
          realtime?.setUnreadCount?.(cnt);
        }
      })
      .catch(() => {});
  }, [isAuthenticated, location.pathname, realtime]);

  /* Close dropdown on outside click */
  useEffect(() => {
    const handler = (e) => {
      if (dropRef.current && !dropRef.current.contains(e.target)) setDropdownOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  /* Close mobile menu on route change */
  useEffect(() => {
    const timeout = window.setTimeout(() => setMobileOpen(false), 0);
    return () => window.clearTimeout(timeout);
  }, [location.pathname]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDropdownOpen(false), 0);
    return () => window.clearTimeout(timeout);
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate("/login", { state: { logoutMessage: "You have been signed out. See you soon! 🌿" } });
  };

  const scrollNavigation = (direction) => {
    navLinksRef.current?.scrollBy({ left: direction * 320, behavior: "smooth" });
  };

  const items = isAuthenticated && user?.role ? NAV[user.role] || [] : [];
  const displayCount = realtime?.unreadCount ?? unreadCount;
  const cartCount = Number(realtime?.cartCount) || 0;
  const dashboardPath = {
    buyer: "/buyer/dashboard",
    gardener: "/gardener/dashboard",
    admin: "/admin/dashboard",
  }[user?.role];
  const dashboardLabel = {
    buyer: "Buyer Dashboard",
    gardener: "Gardener Dashboard",
    admin: "Admin Dashboard",
  }[user?.role];

  /* role badge colour */
  const roleBadge = {
    admin:    { bg: C.amberLt, color: C.amber,   label: "Admin"    },
    gardener: { bg: C.greenLt, color: C.green,   label: "Gardener" },
    buyer:    { bg: C.gray100, color: C.gray700,  label: "Buyer"    },
  }[user?.role] || {};

  /* ── Shared styles ── */
  const headerStyle = {
    background: C.white,
    borderBottom: `1px solid ${C.gray100}`,
    position: "sticky",
    top: 0,
    zIndex: 200,
    boxShadow: "0 2px 12px rgba(23,37,28,0.04)",
  };
  const innerStyle = {
    maxWidth: "1440px",
    margin: "0 auto",
    padding: "0 1.25rem",
    height: "72px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
  };

  return (
    <>
      <header style={headerStyle}>
        <div style={innerStyle}>

          {/* ── Brand ── */}
          <Link to={user?.role === "admin" ? "/admin/dashboard" : "/"} aria-label="AgriLink home" style={{ display: "flex", alignItems: "center", textDecoration: "none", flexShrink: 0 }}>
            <img
              src="/agrilink-logo.png"
              alt="AgriLink"
              style={{ display: "block", width: "148px", height: "42px", objectFit: "contain", background: "#fcfcfc", borderRadius: "4px" }}
            />
          </Link>

          {/* ── Desktop nav ── */}
          <nav className="desktop-nav" style={{ display: "flex", alignItems: "center", gap: "6px", flex: 1, minWidth: 0, justifyContent: "flex-end", overflow: "visible" }}>
            {user?.role === "admin" && (
              <button type="button" className="desktop-nav-scroll-button" aria-label="Scroll navigation left" title="Scroll navigation left" onClick={() => scrollNavigation(-1)}>
                <ChevronLeft size={16} />
              </button>
            )}
            <div className="desktop-nav-links" ref={navLinksRef} style={{ display: "flex", alignItems: "center", gap: "2px", flex: 1, minWidth: 0, justifyContent: "flex-start", overflowX: "auto", overflowY: "visible" }}>

            {/* Guest: public links */}
            {!isAuthenticated && (
              <>
                <Link to="/explore" style={navLink(location.pathname === "/explore", user?.role)}>Explore Market</Link>
                <Link to="/about"   style={navLink(location.pathname === "/about", user?.role)}>About</Link>
              </>
            )}

            {/* Authenticated: role-specific nav items */}
            {isAuthenticated && items.map(item => (
              <NavItem key={item.to} to={item.to} label={item.label} icon={item.icon} unreadCount={displayCount} cartCount={cartCount} role={user?.role} />
            ))}
            </div>
            {!isAuthenticated && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0, marginLeft: "auto" }}>
                <InstallAppButton />
                <div style={{ width: "1px", height: "20px", background: C.gray300, margin: "0 4px" }} />
                <Link to="/login" style={{ ...navLink(location.pathname === "/login", user?.role), color: C.green, border: `1px solid ${C.green}` }}>Login</Link>
                <Link to="/register" style={{ ...navLink(location.pathname === "/register", user?.role), background: C.green, color: C.white }}>Register</Link>
              </div>
            )}
            {user?.role === "admin" && (
              <button type="button" className="desktop-nav-scroll-button" aria-label="Scroll navigation right" title="Scroll navigation right" onClick={() => scrollNavigation(1)}>
                <ChevronRight size={16} />
              </button>
            )}

            {/* User avatar / profile dropdown */}
            {isAuthenticated && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                <InstallAppButton />
              <div style={{ position: "relative", marginLeft: "2px" }} ref={dropRef}>
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={dropdownOpen}
                  aria-controls="account-menu"
                  aria-label={`Account menu for ${user?.full_name || user?.fullName || "user"}`}
                  onClick={() => setDropdownOpen((open) => !open)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setDropdownOpen(false);
                  }}
                  style={{
                    display: "flex", alignItems: "center", gap: "6px",
                    background: "none", border: `1px solid ${C.gray300}`,
                    borderRadius: "24px", padding: "5px 10px 5px 5px",
                    cursor: "pointer", color: C.gray700, fontSize: "0.83rem",
                    fontWeight: 600,
                  }}
                >
                  <div style={{ width: "28px", height: "28px", borderRadius: "50%", background: C.greenLt, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <User size={15} color={C.green} />
                  </div>
                  <span style={{ maxWidth: "90px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {user?.full_name || user?.fullName || "Account"}
                  </span>
                  <ChevronDown size={13} style={{ transform: dropdownOpen ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
                </button>

                {dropdownOpen && (
                  <div style={{
                    position: "absolute", top: "calc(100% + 8px)", right: 0,
                    background: C.white, border: `1px solid ${C.gray300}`,
                    borderRadius: "12px", minWidth: "200px",
                    boxShadow: "0 8px 24px rgba(0,0,0,0.12)", zIndex: 300,
                    overflow: "hidden",
                  }} id="account-menu" role="menu" aria-label="Account menu">
                    {/* User info header */}
                    <div style={{ padding: "12px 16px", borderBottom: `1px solid ${C.gray100}` }}>
                      <div style={{ fontSize: "0.9rem", fontWeight: 700, color: C.gray900, marginBottom: "4px" }}>
                        {user?.full_name || user?.fullName || "User"}
                      </div>
                      <span style={{ background: roleBadge.bg, color: roleBadge.color, fontSize: "0.72rem", fontWeight: 700, padding: "2px 8px", borderRadius: "10px" }}>
                        {roleBadge.label}
                      </span>
                    </div>

                    {/* Profile / Settings links */}
                    <div style={{ padding: "6px" }}>
                      {dashboardPath && (
                        <DropLink
                          to={dashboardPath}
                          icon={<LayoutDashboard size={14} />}
                          label={dashboardLabel}
                          role="menuitem"
                          onClick={() => setDropdownOpen(false)}
                        />
                      )}
                      {user?.role === "buyer" && (
                        <DropLink to="/buyer/profile" icon={<User size={14} />} label="My Profile" role="menuitem" onClick={() => setDropdownOpen(false)} />
                      )}
                      {user?.role === "gardener" && (
                        <DropLink to="/gardener/profile" icon={<User size={14} />} label="My Profile" role="menuitem" onClick={() => setDropdownOpen(false)} />
                      )}
                      {user?.role === "admin" && (
                        <DropLink to="/admin/profile" icon={<User size={14} />} label="My Profile" role="menuitem" onClick={() => setDropdownOpen(false)} />
                      )}
                      {user?.role === "admin" && (
                        <DropLink to="/admin/settings" icon={<Settings size={14} />} label="Platform Settings" role="menuitem" onClick={() => setDropdownOpen(false)} />
                      )}
                      <DropLink to="/settings" icon={<Settings size={14} />} label="Account Settings" role="menuitem" onClick={() => setDropdownOpen(false)} />
                    </div>

                    <div style={{ borderTop: `1px solid ${C.gray100}`, padding: "6px" }}>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleLogout}
                        style={{
                          display: "flex", alignItems: "center", gap: "8px",
                          width: "100%", padding: "8px 10px",
                          background: "none", border: "none", borderRadius: "8px",
                          cursor: "pointer", color: C.red, fontSize: "0.85rem",
                          fontWeight: 600, textAlign: "left",
                        }}
                      >
                        <LogOut size={15} /> Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
              </div>
            )}
          </nav>

          {/* ── Mobile hamburger ── */}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            style={{ display: "none", background: "none", border: "none", cursor: "pointer", color: C.gray700, padding: "4px" }}
            className="mobile-menu-btn"
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </header>

      {user?.role === "buyer" && realtime.cartRemovalAlert?.items?.length > 0 && (
        <div
          role="alert"
          aria-live="assertive"
          style={{ position: "fixed", top: "84px", right: "18px", zIndex: 500, width: "min(380px, calc(100vw - 32px))", background: "#fff", border: "1px solid #fecaca", borderLeft: "5px solid #dc2626", borderRadius: 12, padding: "14px 42px 14px 16px", boxShadow: "0 10px 30px rgba(0,0,0,0.16)" }}
        >
          <button
            type="button"
            aria-label="Dismiss cart stock alert"
            onClick={realtime.dismissCartRemovalAlert}
            style={{ position: "absolute", top: 9, right: 9, border: 0, background: "transparent", color: "#6b7280", cursor: "pointer", padding: 4, display: "flex" }}
          >
            <X size={16} />
          </button>
          <strong style={{ display: "block", color: "#991b1b", fontSize: "0.92rem", marginBottom: 4 }}>
            {realtime.cartRemovalAlert.items.length === 1 ? "Unavailable item removed from your cart" : `${realtime.cartRemovalAlert.items.length} unavailable items removed from your cart`}
          </strong>
          <p style={{ color: "#4b5563", fontSize: "0.82rem", margin: "0 0 8px", lineHeight: 1.45 }}>
            {realtime.cartRemovalAlert.items.map((item) => item.product_name).join(", ")} {realtime.cartRemovalAlert.items.length === 1 ? "is" : "are"} no longer available. We removed {realtime.cartRemovalAlert.items.length === 1 ? "it" : "them"} from your cart.
          </p>
          <Link to="/cart" onClick={realtime.dismissCartRemovalAlert} style={{ color: "#166534", fontSize: "0.8rem", fontWeight: 700, textDecoration: "none" }}>
            Review cart
          </Link>
        </div>
      )}

      {/* ── Mobile slide-down menu ── */}
      {mobileOpen && (
        <div className="mobile-menu" style={{
          position: "fixed", top: "72px", left: 0, right: 0, bottom: 0,
          background: C.white, zIndex: 190, overflowY: "auto",
          borderTop: `1px solid ${C.gray300}`,
        }}>
          <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: "2px" }}>
            {!isAuthenticated && (
              <>
                <MobileLink to="/explore"  label="Explore Market" icon={<ShoppingBag size={17} />} />
                <MobileLink to="/about"    label="About"           icon={<AlertCircle size={17} />} />
                <MobileLink to="/login"    label="Login"           icon={<User size={17} />}        />
                <MobileLink to="/register" label="Register"        icon={<Sprout size={17} />}      />
              </>
            )}
            <div style={{ margin: "4px 0" }}>
              <InstallAppButton mobile />
            </div>
            {isAuthenticated && items.map(item => (
              <MobileLink
                key={item.to}
                to={item.to}
                label={item.label}
                icon={item.icon || <Bell size={17} />}
                badge={item.label === "Notifications" ? displayCount : item.label === "Cart" ? cartCount : 0}
              />
            ))}
            {isAuthenticated && (
              <>
                <div style={{ height: "1px", background: C.gray100, margin: "8px 0" }} />
                <button
                  onClick={handleLogout}
                  style={{ display: "flex", alignItems: "center", gap: "10px", padding: "12px", border: "none", background: "none", color: C.red, fontWeight: 600, fontSize: "0.95rem", cursor: "pointer", borderRadius: "10px" }}
                >
                  <LogOut size={17} /> Sign Out
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Responsive hide/show */}
      <style>{`
        @media (max-width: 768px) {
          .mobile-menu-btn { display: flex !important; }
          header nav { display: none !important; }
          header > div { height: 64px !important; }
          .mobile-menu { top: 64px !important; }
        }
        @media (min-width: 769px) {
          .mobile-menu-btn { display: none !important; }
        }
        .desktop-nav { overflow: visible !important; }
        .desktop-nav-links { scrollbar-width: thin; scrollbar-color: ${C.gray300} transparent; }
        .desktop-nav-links::-webkit-scrollbar { height: 4px; }
        .desktop-nav-links::-webkit-scrollbar-thumb { background: ${C.gray300}; border-radius: 999px; }
        .desktop-nav-links > a { flex-shrink: 0; padding: 8px 11px !important; }
        .desktop-nav-links .nav-label { display: inline !important; }
        .desktop-nav-links a:hover { background: ${C.gray100} !important; color: ${user?.role === "admin" ? C.amber : C.green} !important; }
        .desktop-nav-scroll-button { display: flex; align-items: center; justify-content: center; flex: 0 0 26px; width: 26px; height: 30px; padding: 0; border: 1px solid ${C.gray300}; border-radius: 7px; background: ${C.white}; color: ${C.gray700}; cursor: pointer; }
        .desktop-nav-scroll-button:hover { background: ${C.gray100}; }
        @media (max-width: 1200px) and (min-width: 769px) {
          .desktop-nav-scroll-button { flex-basis: 22px; width: 22px; height: 28px; }
          .desktop-nav-links > a { padding: 7px 8px !important; }
          .desktop-nav-links .nav-label { font-size: 0.78rem; }
        }
      `}</style>
    </>
  );
}

/* ─── Dropdown link item ─── */
function DropLink({ to, icon, label, role, onClick }) {
  const location = useLocation();
  const isActive = location.pathname.startsWith(to);
  return (
    <Link to={to} role={role} onClick={onClick} style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px 10px", borderRadius: "8px", textDecoration: "none", fontSize: "0.85rem", fontWeight: 600, color: isActive ? "#16a34a" : "#374151", background: isActive ? "#dcfce7" : "transparent" }}>
      {icon} {label}
    </Link>
  );
}

/* ─── Mobile menu link ─── */
function MobileLink({ to, label, icon, badge }) {
  const location = useLocation();
  const isActive = location.pathname === to || (to !== "/" && location.pathname.startsWith(to));
  return (
    <Link to={to} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "12px", borderRadius: "10px", textDecoration: "none", fontSize: "0.95rem", fontWeight: 600, color: isActive ? "#16a34a" : "#374151", background: isActive ? "#dcfce7" : "transparent" }}>
      {icon}
      {label}
      {badge > 0 && <span style={{ marginLeft: "auto", background: "#dc2626", color: "#fff", fontSize: "0.72rem", borderRadius: "50%", minWidth: "20px", height: "20px", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800 }}>{badge}</span>}
    </Link>
  );
}
