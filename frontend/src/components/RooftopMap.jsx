import { MapContainer, TileLayer, Marker, Popup, Circle } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png",
  iconUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
  shadowUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
});

export default function RooftopMap({ userCoords, products }) {
  const center = userCoords || [23.8067, 90.3638];

  return (
    <div
      style={{
        height: "350px",
        width: "100%",
        borderRadius: "12px",
        overflow: "hidden",
        border: "1px solid #e5e7eb",
        marginBottom: "1.5rem",
      }}
    >
      <MapContainer
        center={center}
        zoom={13}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {userCoords && (
          <Circle
            center={userCoords}
            radius={3000} // 3 kilometers
            pathOptions={{
              color: "#1e7040",
              fillColor: "#1e7040",
              fillOpacity: 0.12,
            }}
          />
        )}

        {products.map((p) => {
          if (!p.latitude || !p.longitude) return null;
          return (
            <Marker
              key={p.product_id}
              position={[parseFloat(p.latitude), parseFloat(p.longitude)]}
            >
              <Popup>
                <strong>{p.product_name}</strong>
                <br />
                Garden: {p.gardener_name}
                <br />
                Area: {p.general_area}
                <br />
                Price: BDT {p.price} / {p.unit}
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
}
