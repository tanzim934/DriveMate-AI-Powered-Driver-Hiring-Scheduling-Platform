import { useCallback, useRef, useState } from 'react';

// Browser-এর Web Speech API দিয়ে বাংলা voice input (Chrome/Edge-এ কাজ করে)।
export function useVoice(onText) {
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);
  const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

  const toggle = useCallback(() => {
    if (!SR) return;
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = new SR();
    rec.lang = 'bn-BD';
    rec.interimResults = false;
    rec.onresult = (e) => onText(e.results[0][0].transcript);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  }, [SR, listening, onText]);

  return { listening, supported: !!SR, toggle };
}
