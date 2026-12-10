import './style.css';
import { startSession } from './discord.js';
import { Net } from './net.js';
import { App } from './ui/app.js';
import { initMusic } from './ui/music.js';

const app = new App(document.getElementById('app')!);
initMusic();

startSession()
  .then((session) => {
    const net = new Net(session, {
      view: (view) => app.setView(view),
      event: (event) => app.onEvent(event),
      error: (message) => app.error(message),
      status: (status, detail) => app.setStatus(status, detail),
    });
    app.attach(net);
    net.connect();
  })
  .catch((err: unknown) => {
    app.setStatus('failed', err instanceof Error ? err.message : String(err));
  });
