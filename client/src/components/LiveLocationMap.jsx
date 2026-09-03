import React from 'react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import { useLocation } from '../context/LocationContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

// Fix default icon paths for Leaflet when using Vite/ESM
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

export default function LiveLocationMap() {
  const { latitude, longitude } = useLocation();
  const { t } = useLanguage();

  if (!latitude || !longitude) {
    return <div>{t("llmLoading")}</div>;
  }

  const position = [latitude, longitude];
  return (
    <MapContainer center={position} zoom={13} style={{ height: '300px', width: '100%' }}>
      <TileLayer
        attribution="&copy; <a href='https://www.openstreetmap.org'>OpenStreetMap</a> contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Marker position={position}>
        <Popup>{t("llmYourLiveLocation")}</Popup>
      </Marker>
    </MapContainer>
  );
}
