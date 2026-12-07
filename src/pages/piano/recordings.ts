export interface SavedTake {
  id: string;
  name: string;
  created: number;
  audio: Blob;
}
type StoredTake = Omit<SavedTake, 'audio'> & { audio: ArrayBuffer | Blob };
function openLibrary(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('songkit-piano-recordings', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('takes', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function listTakes(): Promise<SavedTake[]> {
  const db = await openLibrary();
  try {
    return await new Promise<SavedTake[]>((resolve, reject) => {
      const req = db.transaction('takes').objectStore('takes').getAll();
      req.onsuccess = () =>
        resolve(
          (req.result as StoredTake[])
            .map((take) => ({
              ...take,
              audio:
                take.audio instanceof Blob
                  ? take.audio
                  : new Blob([take.audio], { type: 'audio/wav' }),
            }))
            .sort((a, b) => b.created - a.created),
        );
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}
export async function saveTake(take: SavedTake) {
  const audio = await take.audio.arrayBuffer();
  const db = await openLibrary();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('takes', 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.objectStore('takes').put({ ...take, audio });
    });
  } finally {
    db.close();
  }
}
function wav(chunks: ArrayBuffer[], bytes: number, rate: number) {
  const header = new ArrayBuffer(44),
    view = new DataView(header);
  function tag(offset: number, value: string) {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  }
  tag(0, 'RIFF');
  view.setUint32(4, 36 + bytes, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, bytes, true);
  return new Blob([header, ...chunks], { type: 'audio/wav' });
}
export async function startCapture(context: AudioContext, mix: GainNode) {
  await context.audioWorklet.addModule(import.meta.env.BASE_URL + 'piano-capture.js');
  const node = new AudioWorkletNode(context, 'songkit-piano-capture', {
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [1],
  });
  const chunks: ArrayBuffer[] = [];
  let bytes = 0,
    stopped = false;
  const result = new Promise<Blob>((resolve, reject) => {
    node.port.onmessage = ({ data }: { data: ArrayBuffer | null }) => {
      if (data === null) {
        resolve(wav(chunks, bytes, context.sampleRate));
        return;
      }
      chunks.push(data);
      bytes += data.byteLength;
    };
    node.onprocessorerror = () => reject(new Error('Audio capture failed'));
  }).finally(() => {
    mix.disconnect(node);
    node.disconnect();
    node.port.close();
  });
  mix.connect(node);
  node.connect(context.destination);
  return {
    result,
    stop() {
      if (!stopped) {
        stopped = true;
        node.port.postMessage('stop');
      }
    },
  };
}
