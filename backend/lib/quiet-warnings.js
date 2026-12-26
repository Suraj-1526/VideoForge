// msedge-tts listens for a Node-only websocket event that Bun doesn't have, so
// Bun prints a harmless warning on the first voiceover. Hide just that one.
const warn = console.warn;
console.warn = (...args) => {
  if (args.map(String).join(' ').includes("ws.WebSocket 'unexpected-response'")) return;
  warn(...args);
};
