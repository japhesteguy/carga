// Stands in for the Android app: keeps what the page sends, answers hello, and says the rest when a test asks.
window.sent = [];
window.CargaAndroid = {
  onmessage: null,
  postMessage(text) {
    const m = JSON.parse(text);
    window.sent.push(m);
    if (m.type === 'hello') setTimeout(() => window.fromAndroid({ type: 'state', last: 0, events: [], open: null, notifications: true, canAsk: false, late: false }));
  },
};
window.fromAndroid = (message) => window.CargaAndroid.onmessage?.({ data: JSON.stringify(message) });
