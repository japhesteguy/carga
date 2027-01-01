// Stands in for the Android app: keeps what the page sends, and answers when a test says so.
window.sent = [];
window.CargaAndroid = { postMessage(text) { window.sent.push(JSON.parse(text)); }, onmessage: null };
window.fromAndroid = (message) => window.CargaAndroid.onmessage?.({ data: JSON.stringify(message) });
