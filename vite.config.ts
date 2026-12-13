import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({plugins:[react()],build:{rollupOptions:{output:{manualChunks:{diagram:['@xyflow/react'],scene:['three'],ui:['react','react-dom/client']}}}}})
