import { useState, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import axiosClient from "../../api/axiosClient";
import { ArrowLeft, UploadCloud, X, CheckCircle, Handshake, Award } from "lucide-react";

export default function AddEditProduct() {
  const { id } = useParams();
  const isEditMode = Boolean(id);
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [formData, setFormData] = useState({
    product_name: "",
    category: "vegetables",
    price: "",
    quantity_available: "",
    unit: "kg",
    freshness_note: "Harvested fresh this morning",
    description: "",
    availability: "available",
    image_url: "",
    // Step 4 & 5 enhancements
    harvest_date: "",
    expected_harvest_date: "",
    best_before_date: "",
    freshness_status: "freshly_harvested",
    quality_grade: "Grade A",
    production_method: "Organic Rooftop",
    min_purchase_qty: "1",
    max_purchase_qty: "",
    harvest_availability: "available_now",
    allow_negotiation: true,
    min_negotiable_price: "",
  });

  const [imagePreview, setImagePreview] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(isEditMode);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    if (isEditMode) {
      const fetchProductData = async () => {
        try {
          const res = await axiosClient.get(`/products/${id}`);
          const found = res.data.product || res.data.data;
          if (res.data.success && found) {
            setFormData({
              product_name: found.product_name,
              category: found.category || "vegetables",
              price: found.price,
              quantity_available: found.quantity_available,
              unit: found.unit || "kg",
              freshness_note: found.freshness_note || "",
              description: found.description || "",
              availability: found.availability || "available",
              image_url: found.image_url || "",
              harvest_date: found.harvest_date ? found.harvest_date.split("T")[0] : "",
              expected_harvest_date: found.expected_harvest_date ? found.expected_harvest_date.split("T")[0] : "",
              best_before_date: found.best_before_date ? found.best_before_date.split("T")[0] : "",
              freshness_status: found.freshness_status || "freshly_harvested",
              quality_grade: found.quality_grade || "Grade A",
              production_method: found.production_method || "Organic Rooftop",
              min_purchase_qty: found.min_purchase_qty || "1",
              max_purchase_qty: found.max_purchase_qty || "",
              harvest_availability: found.harvest_availability || "available_now",
              allow_negotiation: found.allow_negotiation === 1 || found.allow_negotiation === true,
              min_negotiable_price: found.min_negotiable_price || "",
            });
            if (found.image_url) {
              setImagePreview(found.image_url);
            }
          } else {
            setError("Product not found.");
          }
        } catch {
          setError("Failed to load product data.");
        } finally {
          setFetching(false);
        }
      };
      fetchProductData();
    }
  }, [id, isEditMode]);

  // Image upload and validation
  const handleImageFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    // Allow selecting the same file again after a failed upload or replacement.
    e.target.value = "";

    const validTypes = ["image/jpeg", "image/png", "image/webp", "image/jpg"];
    if (!validTypes.includes(file.type)) {
      setError("Please select a valid image file (JPEG, PNG, or WebP).");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("Image size exceeds 5MB limit. Please upload a smaller photo.");
      return;
    }

    const uploadFormData = new FormData();
    uploadFormData.append("image", file);

    setUploadingImage(true);
    setError("");

    try {
      const res = await axiosClient.post("/upload/crop-image", uploadFormData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      if (res.data.success && res.data.imageUrl) {
        setFormData((prev) => ({ ...prev, image_url: res.data.imageUrl }));
        setImagePreview(res.data.imageUrl);
        setSuccessMsg("Photo uploaded. Save changes to update this listing.");
      } else {
        setError("Image upload failed. Server did not return a valid URL.");
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to upload produce photo.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleRemoveImage = () => {
    setFormData((prev) => ({ ...prev, image_url: "" }));
    setImagePreview("");
    setSuccessMsg("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccessMsg("");

    if (!isEditMode && !formData.image_url) {
      setLoading(false);
      setError("Please upload a real photograph of this product before publishing.");
      return;
    }

    try {
      const payload = {
        ...formData,
        harvest_date: formData.harvest_date || null,
        expected_harvest_date: formData.expected_harvest_date || null,
        best_before_date: formData.best_before_date || null,
        price: parseFloat(formData.price),
        quantity_available: parseFloat(formData.quantity_available),
        min_purchase_qty: formData.min_purchase_qty ? parseFloat(formData.min_purchase_qty) : 1,
        max_purchase_qty: formData.max_purchase_qty ? parseFloat(formData.max_purchase_qty) : null,
        min_negotiable_price: formData.min_negotiable_price ? parseFloat(formData.min_negotiable_price) : null,
        minimum_acceptable_price: formData.min_negotiable_price ? parseFloat(formData.min_negotiable_price) : null,
        allow_negotiation: formData.allow_negotiation ? 1 : 0,
      };

      if (isEditMode) {
        await axiosClient.put(`/products/${id}`, payload);
        setSuccessMsg("Produce listing updated successfully!");
      } else {
        await axiosClient.post("/products", payload);
        setSuccessMsg("Produce listing published to AgriLink marketplace!");
      }

      setTimeout(() => {
        navigate("/gardener/dashboard");
      }, 1200);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to save produce listing.");
    } finally {
      setLoading(false);
    }
  };

  if (fetching) {
    return (
      <div style={{ maxWidth: "800px", margin: "3rem auto", textAlign: "center", color: "#6b7280" }}>
        Loading listing details...
      </div>
    );
  }

  return (
    <div style={{ maxWidth: "850px", margin: "2rem auto", padding: "0 1.5rem" }}>
      <button
        onClick={() => navigate("/gardener/dashboard")}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "8px",
          background: "none",
          border: "none",
          color: "#4b5563",
          cursor: "pointer",
          fontSize: "0.95rem",
          fontWeight: 600,
          marginBottom: "1.5rem",
        }}
      >
        <ArrowLeft size={18} /> Back to Dashboard
      </button>

      <div
        style={{
          background: "#fff",
          borderRadius: "16px",
          border: "1px solid #e5e7eb",
          padding: "2.5rem",
        }}
      >
        <div style={{ marginBottom: "2rem" }}>
          <h1 style={{ fontSize: "1.8rem", fontWeight: 800, color: "#111827", margin: "0 0 0.5rem" }}>
            {isEditMode ? "Edit Produce Listing" : "List New Rooftop Harvest"}
          </h1>
          <p style={{ color: "#6b7280", fontSize: "0.95rem" }}>
            Provide complete agricultural specifications, harvest timeline, and pricing rules.
          </p>
        </div>

        {error && (
          <div
            style={{
              padding: "1rem",
              background: "#fee2e2",
              border: "1px solid #fecaca",
              color: "#dc2626",
              borderRadius: "8px",
              marginBottom: "1.5rem",
              fontSize: "0.9rem",
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        )}

        {successMsg && (
          <div
            style={{
              padding: "1rem",
              background: "#dcfce7",
              border: "1px solid #bbf7d0",
              color: "#166534",
              borderRadius: "8px",
              marginBottom: "1.5rem",
              fontSize: "0.9rem",
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <CheckCircle size={18} /> {successMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
          {/* Crop Name & Category */}
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "1rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "6px" }}>
                Produce / Crop Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Organic Red Cherry Tomatoes"
                value={formData.product_name}
                onChange={(e) => setFormData({ ...formData, product_name: e.target.value })}
                style={{ width: "100%", padding: "0.75rem", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "0.9rem" }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "6px" }}>
                Category *
              </label>
              <select
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                style={{ width: "100%", padding: "0.75rem", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "0.9rem", background: "#fff" }}
              >
                <option value="vegetables">Vegetables</option>
                <option value="fruits">Fruits</option>
                <option value="herbs">Herbs</option>
                <option value="leafy_greens">Leafy Greens (Shak)</option>
                <option value="microgreens">Microgreens & Sprouts</option>
                <option value="others">Others</option>
              </select>
            </div>
          </div>

          {/* Pricing, Quantity & Unit */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "6px" }}>
                Price (BDT) *
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                placeholder="e.g. 120"
                value={formData.price}
                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                style={{ width: "100%", padding: "0.75rem", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "0.9rem" }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "6px" }}>
                Available Quantity *
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                placeholder="e.g. 15.5"
                value={formData.quantity_available}
                onChange={(e) => setFormData({ ...formData, quantity_available: e.target.value })}
                style={{ width: "100%", padding: "0.75rem", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "0.9rem" }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "6px" }}>
                Measurement Unit *
              </label>
              <select
                value={formData.unit}
                onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                style={{ width: "100%", padding: "0.75rem", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "0.9rem", background: "#fff" }}
              >
                <option value="kg">kg (Kilogram)</option>
                <option value="gram">gram</option>
                <option value="piece">piece (Piece)</option>
                <option value="dozen">dozen (12 pcs)</option>
                <option value="bundle">bundle (Aati)</option>
                <option value="250g">250g</option>
                <option value="500g">500g</option>
              </select>
            </div>
          </div>

          {/* Harvest & Quality Specifications (Step 4) */}
          <div style={{ background: "#f8fafc", padding: "1.25rem", borderRadius: "12px", border: "1px solid #e2e8f0" }}>
            <h4 style={{ margin: "0 0 1rem", fontSize: "0.95rem", fontWeight: 800, color: "#1e293b", display: "flex", alignItems: "center", gap: "6px" }}>
              <Award size={18} color="#1e7040" /> Harvest & Agricultural Attributes
            </h4>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem", marginBottom: "1rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "4px" }}>
                  Freshness Status
                </label>
                <select
                  value={formData.freshness_status}
                  onChange={(e) => setFormData({ ...formData, freshness_status: e.target.value })}
                  style={{ width: "100%", padding: "0.6rem", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.85rem", background: "#fff" }}
                >
                  <option value="freshly_harvested">Freshly Harvested Today</option>
                  <option value="harvested_today">Harvested Today</option>
                  <option value="harvesting_soon">Harvesting Soon</option>
                  <option value="pre_order">Pre-Order</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "4px" }}>
                  Quality Grade
                </label>
                <select
                  value={formData.quality_grade}
                  onChange={(e) => setFormData({ ...formData, quality_grade: e.target.value })}
                  style={{ width: "100%", padding: "0.6rem", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.85rem", background: "#fff" }}
                >
                  <option value="Grade A">Grade A (Premium Export Quality)</option>
                  <option value="Grade B">Grade B (Standard Kitchen Fresh)</option>
                  <option value="Premium Organic">Premium Organic</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "4px" }}>
                  Production Method
                </label>
                <select
                  value={formData.production_method}
                  onChange={(e) => setFormData({ ...formData, production_method: e.target.value })}
                  style={{ width: "100%", padding: "0.6rem", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.85rem", background: "#fff" }}
                >
                  <option value="Organic Rooftop">Organic Rooftop Soil</option>
                  <option value="Hydroponic">Hydroponic / Aquaponic</option>
                  <option value="Pesticide-Free">Pesticide-Free Traditional</option>
                  <option value="Vertical Garden">Vertical Tower Garden</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "4px" }}>
                  Harvest Availability
                </label>
                <select
                  value={formData.harvest_availability}
                  onChange={(e) => setFormData({ ...formData, harvest_availability: e.target.value })}
                  style={{ width: "100%", padding: "0.6rem", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.85rem", background: "#fff" }}
                >
                  <option value="available_now">Available Now</option>
                  <option value="available_tomorrow">Available Tomorrow</option>
                  <option value="pre_order">Pre-order</option>
                  <option value="out_of_stock">Out of Stock</option>
                  <option value="temporarily_unavailable">Temporarily Unavailable</option>
                </select>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "4px" }}>
                  Actual Harvest Date
                </label>
                <input
                  type="date"
                  value={formData.harvest_date}
                  onChange={(e) => setFormData({ ...formData, harvest_date: e.target.value })}
                  style={{ width: "100%", padding: "0.55rem", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.85rem" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "4px" }}>
                  Expected Harvest Date
                </label>
                <input
                  type="date"
                  value={formData.expected_harvest_date}
                  onChange={(e) => setFormData({ ...formData, expected_harvest_date: e.target.value })}
                  style={{ width: "100%", padding: "0.55rem", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.85rem" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "4px" }}>
                  Best Before Date
                </label>
                <input
                  type="date"
                  value={formData.best_before_date}
                  onChange={(e) => setFormData({ ...formData, best_before_date: e.target.value })}
                  style={{ width: "100%", padding: "0.55rem", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.85rem" }}
                />
              </div>
            </div>
          </div>

          {/* Smart Bidding & Negotiation Rules (Step 2) */}
          <div style={{ background: "#fffbeb", padding: "1.25rem", borderRadius: "12px", border: "1px solid #fde68a" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Handshake size={20} color="#d97706" />
                <div>
                  <h4 style={{ margin: 0, fontSize: "0.95rem", fontWeight: 800, color: "#92400e" }}>
                    Allow Price Negotiation (Smart Bidding)
                  </h4>
                  <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "#b45309" }}>
                    Enable buyers to submit offers and counteroffers on this listing.
                  </p>
                </div>
              </div>

              <input
                type="checkbox"
                checked={formData.allow_negotiation}
                onChange={(e) => setFormData({ ...formData, allow_negotiation: e.target.checked })}
                style={{ width: "20px", height: "20px", cursor: "pointer", accentColor: "#d97706" }}
              />
            </div>

            {formData.allow_negotiation && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginTop: "1rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#92400e", marginBottom: "4px" }}>
                    Minimum Acceptable Unit Price (BDT):
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="E.g. 90 (offers below will be auto-rejected)"
                    value={formData.min_negotiable_price}
                    onChange={(e) => setFormData({ ...formData, min_negotiable_price: e.target.value })}
                    style={{ width: "100%", padding: "0.55rem", borderRadius: "6px", border: "1px solid #fcd34d", fontSize: "0.85rem", background: "#fff" }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#92400e", marginBottom: "4px" }}>
                    Min / Max Purchase Quantity:
                  </label>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <input
                      type="number"
                      step="any"
                      placeholder="Min qty"
                      value={formData.min_purchase_qty}
                      onChange={(e) => setFormData({ ...formData, min_purchase_qty: e.target.value })}
                      style={{ width: "50%", padding: "0.55rem", borderRadius: "6px", border: "1px solid #fcd34d", fontSize: "0.85rem", background: "#fff" }}
                    />
                    <input
                      type="number"
                      step="any"
                      placeholder="Max limit"
                      value={formData.max_purchase_qty}
                      onChange={(e) => setFormData({ ...formData, max_purchase_qty: e.target.value })}
                      style={{ width: "50%", padding: "0.55rem", borderRadius: "6px", border: "1px solid #fcd34d", fontSize: "0.85rem", background: "#fff" }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Description */}
          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "6px" }}>
              Description & Harvest Story
            </label>
            <textarea
              rows={4}
              placeholder="Describe how this produce was grown, sunlight exposure, soil nutrients, or pesticide-free care..."
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              style={{ width: "100%", padding: "0.75rem", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "0.9rem" }}
            />
          </div>

          {/* Photo Upload */}
          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "6px" }}>
              Produce Photo <span style={{ color: "#6b7280", fontWeight: 500 }}>(recommended)</span>
            </label>
            <p style={{ margin: "0 0 0.75rem", color: "#6b7280", fontSize: "0.82rem" }}>
              Upload a clear photo of your own harvest. It will appear on this product listing and can be replaced when you edit it.
            </p>

            {imagePreview ? (
              <div style={{ position: "relative", width: "160px", height: "160px", borderRadius: "12px", overflow: "hidden", border: "1px solid #e5e7eb" }}>
                <img src={imagePreview} alt={formData.product_name ? `${formData.product_name} photo preview` : "Produce photo preview"} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingImage}
                  style={{ position: "absolute", left: 8, bottom: 8, padding: "6px 9px", border: 0, borderRadius: 7, background: "#fff", color: "#174b35", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  {uploadingImage ? "Uploading…" : "Replace photo"}
                </button>
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  style={{
                    position: "absolute",
                    top: "6px",
                    right: "6px",
                    background: "rgba(0,0,0,0.6)",
                    color: "#fff",
                    border: "none",
                    borderRadius: "50%",
                    width: "26px",
                    height: "26px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: "2px dashed #d1d5db",
                  borderRadius: "12px",
                  padding: "2rem",
                  textAlign: "center",
                  cursor: "pointer",
                  background: "#f9fafb",
                }}
              >
                <UploadCloud size={36} color="#6b7280" style={{ margin: "0 auto 8px" }} />
                <p style={{ margin: 0, fontWeight: 600, fontSize: "0.9rem", color: "#374151" }}>
                  {uploadingImage ? "Uploading photograph..." : "Click to upload produce photograph"}
                </p>
                <p style={{ margin: "4px 0 0", fontSize: "0.75rem", color: "#9ca3af" }}>
                  A real JPEG, PNG, or WebP photo up to 5MB is required
                </p>
              </div>
            )}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleImageFileChange}
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              style={{ display: "none" }}
            />
          </div>

          <button
            type="submit"
            disabled={loading || uploadingImage}
            style={{
              background: "#1e7040",
              color: "#fff",
              border: "none",
              padding: "0.85rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "1rem",
              cursor: loading ? "not-allowed" : "pointer",
              marginTop: "1rem",
            }}
          >
            {loading ? "Publishing listing..." : isEditMode ? "Save Changes" : "Publish to Marketplace"}
          </button>
        </form>
      </div>
    </div>
  );
}
