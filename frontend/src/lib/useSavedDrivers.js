import { useCallback, useEffect, useState } from 'react';

const KEY = 'dm_saved_drivers';

// পছন্দের ড্রাইভার localStorage-এ থাকে (শুধু UI preference, কোনো গোপন ডেটা নয়)।
export function useSavedDrivers() {
  const [saved, setSaved] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(saved));
  }, [saved]);

  const isSaved = useCallback((id) => saved.some((d) => d.id === id), [saved]);

  const toggle = useCallback((d) => {
    setSaved((list) =>
      list.some((x) => x.id === d.id)
        ? list.filter((x) => x.id !== d.id)
        : [...list, { id: d.id, username: d.username, photo: d.photo, rating: d.rating, vehicles: d.vehicles, areas: d.areas, rates: d.rates }]
    );
  }, []);

  return { saved, isSaved, toggle };
}
