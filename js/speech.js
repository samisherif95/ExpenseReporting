// Thin wrapper over the browser's speech recognition (Safari, Chrome, Edge).
const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const canListen = Boolean(Recognition);

/** Starts listening. Calls onText as words arrive, then onEnd(text, errorCode) once. */
export function listen({ onText, onEnd }) {
  const rec = new Recognition();
  rec.lang = /^en\b/i.test(navigator.language) ? navigator.language : 'en-GB';
  rec.interimResults = true;
  rec.continuous = false;
  let text = '', error = null, done = false;
  const finish = () => { if (!done) { done = true; onEnd(text.trim(), error); } };
  rec.onresult = (e) => {
    text = [...e.results].map((r) => r[0].transcript.trim()).join(' ');
    onText(text);
  };
  rec.onerror = (e) => { error = e.error; };
  rec.onend = finish;
  try { rec.start(); } catch (e) { error = 'failed'; setTimeout(finish); }
  return {
    // Some iPhones never fire "end" after stop(), so do not depend on it.
    stop() { try { rec.stop(); } catch { /* already stopped */ } setTimeout(finish, 1200); },
    cancel() { done = true; try { rec.abort(); } catch { /* already stopped */ } },
  };
}
