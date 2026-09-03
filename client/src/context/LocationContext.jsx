import { createContext, useContext, useEffect, useState } from 'react';
import { getToken } from '../api/auth.js';

const LocationContext = createContext({ latitude: null, longitude: null });

export function LocationProvider({ children }) {
  const [location, setLocation] = useState({ latitude: null, longitude: null });

  useEffect(() => {
    let cancelled = false;
    const fetchLocation = async () => {
      try {
        const res = await fetch('/api/tracking/current', {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        if (cancelled) return;
        const data = await res.json();
        if (data.success && data.location) {
          setLocation({ latitude: data.location.latitude, longitude: data.location.longitude });
        }
      } catch (err) {
        console.error('Live location fetch error', err);
      }
    };
    // Initial fetch
    fetchLocation();
    const intervalId = setInterval(fetchLocation, 5000);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, []);

  return <LocationContext.Provider value={location}>{children}</LocationContext.Provider>;
}

export function useLocation() {
  return useContext(LocationContext);
}
