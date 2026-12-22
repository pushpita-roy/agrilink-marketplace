/* eslint-disable react-refresh/only-export-components */
import { createContext, useState } from "react";

export const AuthContext = createContext();

function getStoredUser(token) {
  if (!token) return null;
  try {
    const savedUser = localStorage.getItem("agrilink_user");
    return savedUser ? JSON.parse(savedUser) : null;
  } catch {
    localStorage.removeItem("agrilink_user");
    localStorage.removeItem("agrilink_token");
    return null;
  }
}

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => localStorage.getItem("agrilink_token"));
  const [user, setUser] = useState(() => getStoredUser(localStorage.getItem("agrilink_token")));

  const login = (userData, userToken) => {
    setUser(userData);
    setToken(userToken);
    localStorage.setItem("agrilink_token", userToken);
    localStorage.setItem("agrilink_user", JSON.stringify(userData));
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem("agrilink_token");
    localStorage.removeItem("agrilink_user");
  };

  return (
    <AuthContext.Provider
      value={{ user, token, login, logout, isAuthenticated: !!token }}
    >
      {children}
    </AuthContext.Provider>
  );
};
