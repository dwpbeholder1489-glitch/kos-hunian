'use client';

import { Component } from 'react';

function diagnosticCode(error) {
  const message = typeof error?.message === 'string' ? error.message : '';
  const react = /Minified React error #(\d{1,4})\b/.exec(message);
  if (react) return 'REACT-' + react[1];
  if (error?.name === 'ChunkLoadError' || /loading chunk|dynamically imported module/i.test(message)) return 'BERKAS';
  if (/websocket|realtime/i.test(message)) return 'LIVE';
  if (error?.name === 'TypeError') return 'TIPE';
  if (error?.name === 'RangeError') return 'RENTANG';
  return 'TAMPILAN';
}

export function ChatRecovery({ error, thread = false, onRetry, onBack }) {
  const place = thread ? 'PESAN' : 'DAFTAR';
  return <section className="panel stack" role="alert">
    <h2>{thread ? 'Percakapan belum dapat ditampilkan' : 'Daftar chat belum dapat ditampilkan'}</h2>
    <p>{thread ? 'Coba buka ulang percakapan atau kembali ke daftar chat.' : 'Buka ulang daftar untuk memuat versi terbaru.'}</p>
    <div className="row">
      {onRetry && <button type="button" className="primary" onClick={onRetry}>Coba lagi</button>}
      {onBack
        ? <button type="button" onClick={onBack}>Kembali ke daftar chat</button>
        : <button type="button" className="primary" onClick={() => window.location.replace('/chat?ulang=' + Date.now())}>Buka ulang daftar chat</button>}
    </div>
    <small className="muted">Kode galat: CHAT-{place}-{diagnosticCode(error)}</small>
  </section>;
}

export default class ChatThreadBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    return this.state.error
      ? <ChatRecovery error={this.state.error} thread onBack={this.props.onBack}
          onRetry={() => this.setState({ error: null })} />
      : this.props.children;
  }
}
