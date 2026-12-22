import axios from "axios";

const axiosClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.PROD ? "/api" : "http://localhost:5000/api"),
  headers: {
    "Content-Type": "application/json",
  },
});

axiosClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("agrilink_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

axiosClient.interceptors.response.use(
  (response) => {
    const method = response.config?.method?.toLowerCase();
    const url = response.config?.url || "";
    const cartChanged =
      (method === "post" && (url.includes("/orders/cart/add") || url.includes("/orders/checkout"))) ||
      ((method === "put" || method === "delete") && url.includes("/orders/cart/"));
    if (cartChanged && typeof window !== "undefined") {
      window.dispatchEvent(new Event("agrilink:cart-updated"));
    }
    return response;
  },
  (error) => Promise.reject(error),
);

export default axiosClient;
