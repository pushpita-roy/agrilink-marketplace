import { useContext } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthContext } from "./context/AuthContext";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import ChatbotWidget from "./components/ChatbotWidget";
import MessageToastHost from "./components/MessageToastHost";
import NotificationToastHost from "./components/NotificationToastHost";
import AudioCallHost from "./components/AudioCallHost";

// Public & Auth Pages
import Home from "./pages/Home";
import Explore from "./pages/Explore";
import ProductDetails from "./pages/ProductDetails";
import About from "./pages/About";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";

// Buyer Pages
import BuyerDashboard from "./pages/buyer/BuyerDashboard";
import BuyerProfile from "./pages/buyer/BuyerProfile";
import Cart from "./pages/buyer/cart";
import OrderConfirmation from "./pages/buyer/OrderConfirmation";
import MyOrders from "./pages/buyer/MyOrders";
import BuyerOffers from "./pages/buyer/BuyerOffers";
import Wishlist from "./pages/buyer/Wishlist";
import BuyerAuctions from "./pages/buyer/BuyerAuctions";

// Gardener Pages
import GardenerDashboard from "./pages/gardener/GardenerDashboard";
import AddEditProduct from "./pages/gardener/AddEditProduct";
import GardenerProfile from "./pages/gardener/GardenerProfile";
import GardenerPublicProfile from "./pages/gardener/GardenerPublicProfile";
import GardenerInventory from "./pages/gardener/GardenerInventory";
import GardenerOffers from "./pages/gardener/GardenerOffers";
import GardenerReviews from "./pages/gardener/GardenerReviews";
import GardenerEarnings from "./pages/gardener/GardenerEarnings";
import GardenerPickupSlots from "./pages/gardener/GardenerPickupSlots";
import GardenerAuctions from "./pages/gardener/GardenerAuctions";

// Admin & Platform Pages
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminUsers from "./pages/admin/AdminUsers";
import AdminProducts from "./pages/admin/AdminProducts";
import AdminOrders from "./pages/admin/AdminOrders";
import AdminOffers from "./pages/admin/AdminOffers";
import AdminInventory from "./pages/admin/AdminInventory";
import AdminPayments from "./pages/admin/AdminPayments";
import AdminLogs from "./pages/admin/AdminLogs";
import AdminReviews from "./pages/admin/AdminReviews";
import AdminPlatformSettings from "./pages/admin/AdminPlatformSettings";
import AdminProfile from "./pages/admin/AdminProfile";
import AdminReports from "./pages/admin/AdminReports";
import ChatbotPage from "./pages/shared/ChatbotPage";
import WeatherTips from "./pages/shared/WeatherTips";
import NotificationsPage from "./pages/shared/NotificationsPage";
import Settings from "./pages/shared/settings";
import ChatPage from "./pages/shared/ChatPage";

function ProtectedRoute({ roles, children }) {
  const { user, isAuthenticated } = useContext(AuthContext);
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (!user || !roles.includes(user.role)) {
    const destination = {
      buyer: "/buyer/dashboard",
      gardener: "/gardener/dashboard",
      admin: "/admin/dashboard",
    }[user?.role] || "/";
    return <Navigate to={destination} replace />;
  }
  return children;
}

export default function App() {
  const { user } = useContext(AuthContext);
  return (
    <div
      style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}
    >
      <Navbar />
      <MessageToastHost />
      <NotificationToastHost />
      <AudioCallHost />
      <main style={{ flex: 1 }}>
        <Routes>
          {/* Public Pages */}
          <Route path="/" element={user?.role === "admin" ? <Navigate to="/admin/dashboard" replace /> : <Home />} />
          <Route path="/explore" element={user?.role === "admin" ? <Navigate to="/admin/products" replace /> : <Explore />} />
          <Route path="/products/:id" element={user?.role === "admin" ? <Navigate to="/admin/products" replace /> : <ProductDetails />} />
          <Route path="/about" element={<About />} />

          {/* Authentication Pages */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />

          {/* Buyer Module */}
          <Route path="/buyer/dashboard" element={<ProtectedRoute roles={["buyer"]}><BuyerDashboard /></ProtectedRoute>} />
          <Route path="/buyer/profile" element={<ProtectedRoute roles={["buyer"]}><BuyerProfile /></ProtectedRoute>} />
          <Route path="/cart" element={<ProtectedRoute roles={["buyer"]}><Cart /></ProtectedRoute>} />
          <Route path="/order-confirmation/:orderNumber" element={<ProtectedRoute roles={["buyer"]}><OrderConfirmation /></ProtectedRoute>} />
          <Route path="/order-confirmation" element={<ProtectedRoute roles={["buyer"]}><OrderConfirmation /></ProtectedRoute>} />
          <Route path="/buyer/orders" element={<ProtectedRoute roles={["buyer"]}><MyOrders /></ProtectedRoute>} />
          <Route path="/buyer/offers" element={<ProtectedRoute roles={["buyer"]}><BuyerOffers /></ProtectedRoute>} />
          <Route path="/buyer/wishlist" element={<ProtectedRoute roles={["buyer"]}><Wishlist /></ProtectedRoute>} />
          <Route path="/buyer/auctions" element={<ProtectedRoute roles={["buyer"]}><BuyerAuctions /></ProtectedRoute>} />

          {/* Gardener Module */}
          <Route path="/gardener/dashboard" element={<ProtectedRoute roles={["gardener"]}><GardenerDashboard section="dashboard" /></ProtectedRoute>} />
          <Route path="/gardener/profile" element={<ProtectedRoute roles={["gardener"]}><GardenerProfile /></ProtectedRoute>} />
          <Route path="/gardener/products/new" element={<ProtectedRoute roles={["gardener"]}><AddEditProduct /></ProtectedRoute>} />
          <Route path="/gardener/products/edit/:id" element={<ProtectedRoute roles={["gardener"]}><AddEditProduct /></ProtectedRoute>} />
          <Route path="/gardener/products" element={<ProtectedRoute roles={["gardener"]}><GardenerDashboard section="products" /></ProtectedRoute>} />
          <Route path="/gardener/inventory" element={<ProtectedRoute roles={["gardener"]}><GardenerInventory /></ProtectedRoute>} />
          <Route path="/gardener/orders" element={<ProtectedRoute roles={["gardener"]}><GardenerDashboard section="orders" /></ProtectedRoute>} />
          <Route path="/gardener/offers" element={<ProtectedRoute roles={["gardener"]}><GardenerOffers /></ProtectedRoute>} />
          <Route path="/gardener/reviews" element={<ProtectedRoute roles={["gardener"]}><GardenerReviews /></ProtectedRoute>} />
          <Route path="/gardener/earnings" element={<ProtectedRoute roles={["gardener"]}><GardenerEarnings /></ProtectedRoute>} />
          <Route path="/gardener/pickup-slots" element={<ProtectedRoute roles={["gardener"]}><GardenerPickupSlots /></ProtectedRoute>} />
          <Route path="/gardener/auctions" element={<ProtectedRoute roles={["gardener"]}><GardenerAuctions /></ProtectedRoute>} />
          <Route path="/gardeners/:id" element={user?.role === "admin" ? <Navigate to="/admin/users" replace /> : <GardenerPublicProfile />} />

          {/* Admin Module */}
          <Route path="/admin/dashboard" element={<ProtectedRoute roles={["admin"]}><AdminDashboard /></ProtectedRoute>} />
          <Route path="/admin/analytics" element={<ProtectedRoute roles={["admin"]}><Navigate to="/admin/dashboard" replace /></ProtectedRoute>} />
          <Route path="/admin/users" element={<ProtectedRoute roles={["admin"]}><AdminUsers /></ProtectedRoute>} />
          <Route path="/admin/products" element={<ProtectedRoute roles={["admin"]}><AdminProducts /></ProtectedRoute>} />
          <Route path="/admin/orders" element={<ProtectedRoute roles={["admin"]}><AdminOrders /></ProtectedRoute>} />
          <Route path="/admin/offers" element={<ProtectedRoute roles={["admin"]}><AdminOffers /></ProtectedRoute>} />
          <Route path="/admin/reviews" element={<ProtectedRoute roles={["admin"]}><AdminReviews /></ProtectedRoute>} />
          <Route path="/admin/inventory" element={<ProtectedRoute roles={["admin"]}><AdminInventory /></ProtectedRoute>} />
          <Route path="/admin/payments" element={<ProtectedRoute roles={["admin"]}><AdminPayments /></ProtectedRoute>} />
          <Route path="/admin/reports" element={<ProtectedRoute roles={["admin"]}><AdminReports /></ProtectedRoute>} />
          <Route path="/admin/logs" element={<ProtectedRoute roles={["admin"]}><AdminLogs /></ProtectedRoute>} />
          <Route path="/admin/profile" element={<ProtectedRoute roles={["admin"]}><AdminProfile /></ProtectedRoute>} />
          <Route path="/admin/settings" element={<ProtectedRoute roles={["admin"]}><AdminPlatformSettings /></ProtectedRoute>} />

          {/* Additional Platform Pages */}
          <Route path="/chatbot" element={<ChatbotPage />} />
          <Route path="/weather" element={<ProtectedRoute roles={["gardener"]}><WeatherTips /></ProtectedRoute>} />
          <Route path="/notifications" element={<ProtectedRoute roles={["buyer", "gardener", "admin"]}><NotificationsPage /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute roles={["buyer", "gardener", "admin"]}><Settings /></ProtectedRoute>} />
          <Route path="/messages" element={<ProtectedRoute roles={["buyer", "gardener"]}><ChatPage /></ProtectedRoute>} />
          <Route path="/chat" element={<ProtectedRoute roles={["buyer", "gardener"]}><ChatPage /></ProtectedRoute>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {!["admin", "gardener"].includes(user?.role) && <ChatbotWidget />}
      <Footer />
    </div>
  );
}
