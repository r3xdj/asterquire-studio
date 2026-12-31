import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge } from '../shared/api'
const bridge: Bridge = {
  mac: process.platform === 'darwin',
  practice: process.argv.includes('--studio-rehearsal'),
  invoke: (key, payload) => ipcRenderer.invoke('studio:invoke', key, payload),
  onChange: (callback) => {
    const listener = (_: unknown, name: string) => callback(name)
    ipcRenderer.on('studio:change', listener)
    return () => {
      ipcRenderer.removeListener('studio:change', listener)
    }
  },
}
contextBridge.exposeInMainWorld('studio', bridge)
