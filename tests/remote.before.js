// An Android app that doesn't answer hello, to see that Carga opens anyway. tests/remote.js answers by hand later.
window.sent = [];
window.CargaAndroid = {
  onmessage: null,
  postMessage(text) {
    const m = JSON.parse(text);
    window.sent.push(m);
    if (m.type === 'hello') window.helloAt = { time: performance.now(), empty: !document.getElementById('main').innerHTML };
  },
};
window.fromAndroid = (message) => window.CargaAndroid.onmessage?.({ data: JSON.stringify(message) });
