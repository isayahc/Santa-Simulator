import {defineConfig} from 'vite';

// The worker awaits the WASM compiler before accepting any commands.
export default defineConfig({worker:{format:'es'}});
